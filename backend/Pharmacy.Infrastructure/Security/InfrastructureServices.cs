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

    public async Task<(bool Found, int StatusCode, string? ResponseBody)> CheckAsync(
        string? idempotencyKey, string operation, object requestPayload, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(idempotencyKey))
            throw AppException.BadRequest("Idempotency-Key header is required for this operation.", "MISSING_IDEMPOTENCY_KEY");

        var key = idempotencyKey.Trim();
        var hash = ComputeHash(requestPayload);

        var existing = await _db.IdempotencyRecords.AsNoTracking()
            .FirstOrDefaultAsync(r => r.IdempotencyKey == key && r.Operation == operation, ct);

        if (existing is null) return (false, 0, null);
        if (!string.Equals(existing.RequestHash, hash, StringComparison.Ordinal))
            throw AppException.Conflict("Idempotency-Key was already used with a different request payload.", "IDEMPOTENCY_CONFLICT");

        return (true, existing.ResponseStatusCode, existing.ResponseBody);
    }

    public async Task StoreAsync(
        string idempotencyKey, string operation, object requestPayload, int statusCode, object responsePayload, CancellationToken ct = default)
    {
        _db.IdempotencyRecords.Add(new IdempotencyRecord
        {
            IdempotencyKey = idempotencyKey.Trim(),
            Operation = operation,
            RequestHash = ComputeHash(requestPayload),
            ResponseStatusCode = statusCode,
            ResponseBody = JsonSerializer.Serialize(responsePayload, new JsonSerializerOptions(JsonSerializerDefaults.Web)),
            CreatedAt = DateTime.UtcNow
        });
        await _db.SaveChangesAsync(ct);
    }

    private static string ComputeHash(object payload)
    {
        var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(json));
        return Convert.ToHexString(bytes);
    }
}
