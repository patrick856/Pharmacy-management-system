using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Pharmacy.Application.Common;
using Pharmacy.Application.Interfaces;
using Pharmacy.Domain.Entities;

namespace Pharmacy.Infrastructure.Security;

public sealed class PasswordService : IPasswordService
{
    private readonly PasswordHasher<UserAccount> _hasher = new();

    public string HashPassword(UserAccount user, string password) =>
        _hasher.HashPassword(user, password);

    public bool VerifyPassword(UserAccount user, string password) =>
        _hasher.VerifyHashedPassword(user, user.PasswordHash, password) != PasswordVerificationResult.Failed;
}

public sealed class AuditService : IAuditService
{
    private readonly IPharmacyDbContext _db;

    public AuditService(IPharmacyDbContext db) => _db = db;

    public async Task RecordAsync(
        long actorUserId,
        string action,
        string targetType,
        string targetId,
        string? reason = null,
        object? details = null,
        CancellationToken ct = default)
    {
        _db.AuditLogs.Add(new AuditLog
        {
            ActorUserId = actorUserId,
            Action = action,
            TargetType = targetType,
            TargetId = targetId,
            Reason = reason,
            OccurredAt = DateTime.UtcNow,
            Details = details is null ? null : JsonSerializer.Serialize(details)
        });
        await _db.SaveChangesAsync(ct);
    }
}

public sealed class IdempotencyService : IIdempotencyService
{
    private readonly IPharmacyDbContext _db;

    public IdempotencyService(IPharmacyDbContext db) => _db = db;

    public async Task<(bool Found, int StatusCode, string? ResponseBody)> BeginAsync(
        string? idempotencyKey, string operation, object requestPayload, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(idempotencyKey))
            throw AppException.BadRequest("Idempotency-Key header is required for this operation.", "MISSING_IDEMPOTENCY_KEY");

        var key = idempotencyKey.Trim();
        var hash = ComputeHash(requestPayload);

        var existing = await _db.IdempotencyRecords.AsNoTracking()
            .FirstOrDefaultAsync(r => r.IdempotencyKey == key && r.Operation == operation, ct);

        if (existing is not null)
        {
            if (!string.Equals(existing.RequestHash, hash, StringComparison.Ordinal))
                throw AppException.Conflict("Idempotency-Key was already used with a different request payload.", "IDEMPOTENCY_CONFLICT");
            if (existing.ResponseStatusCode == 0)
                throw AppException.Conflict("This operation is already being processed. Retry shortly with the same key.", "IDEMPOTENCY_IN_PROGRESS");
            return (true, existing.ResponseStatusCode, existing.ResponseBody);
        }

        var reservation = new IdempotencyRecord
        {
            IdempotencyKey = key,
            Operation = operation,
            RequestHash = hash,
            ResponseStatusCode = 0,
            ResponseBody = string.Empty,
            CreatedAt = DateTime.UtcNow
        };
        _db.IdempotencyRecords.Add(reservation);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // The unique key is the cross-request/process lock. A competing request
            // must not run the business operation while the first request is active.
            throw AppException.Conflict("This operation is already being processed. Retry shortly with the same key.", "IDEMPOTENCY_IN_PROGRESS");
        }

        return (false, 0, null);
    }

    public async Task StoreAsync(
        string idempotencyKey, string operation, object requestPayload, int statusCode, object responsePayload, CancellationToken ct = default)
    {
        var record = await _db.IdempotencyRecords.FirstOrDefaultAsync(
            r => r.IdempotencyKey == idempotencyKey.Trim() && r.Operation == operation, ct)
            ?? throw AppException.Conflict("The idempotency reservation was lost. Retry with a new key.", "IDEMPOTENCY_RESERVATION_LOST");
        if (record.RequestHash != ComputeHash(requestPayload))
            throw AppException.Conflict("Idempotency-Key payload changed during processing.", "IDEMPOTENCY_CONFLICT");
        record.ResponseStatusCode = statusCode;
        record.ResponseBody = JsonSerializer.Serialize(responsePayload, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        await _db.SaveChangesAsync(ct);
    }

    public async Task ReleaseAsync(string idempotencyKey, string operation, CancellationToken ct = default)
    {
        var record = await _db.IdempotencyRecords.FirstOrDefaultAsync(
            r => r.IdempotencyKey == idempotencyKey.Trim() && r.Operation == operation && r.ResponseStatusCode == 0, ct);
        if (record is null) return;
        _db.IdempotencyRecords.Remove(record);
        await _db.SaveChangesAsync(ct);
    }

    private static string ComputeHash(object payload)
    {
        var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(json));
        return Convert.ToHexString(bytes);
    }
}
