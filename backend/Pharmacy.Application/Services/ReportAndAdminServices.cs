using Microsoft.EntityFrameworkCore;
using Pharmacy.Application.Common;
using Pharmacy.Application.DTOs;
using Pharmacy.Application.Interfaces;
using Pharmacy.Domain.Constants;
using Pharmacy.Domain.Entities;

namespace Pharmacy.Application.Services;

public sealed class ReportService
{
    private readonly IPharmacyDbContext _db;

    public ReportService(IPharmacyDbContext db) => _db = db;

    public async Task<object> GetInventoryReportAsync(decimal lowStockThreshold, int nearExpiryDays, CancellationToken ct, bool countsOnly = false)
    {
        var today = CairoClock.TodayInCairo();
        var nearCutoff = today.AddDays(nearExpiryDays);

        var products = await _db.Products.AsNoTracking().Include(p => p.Batches).ToListAsync(ct);
        var batches = await _db.Batches.AsNoTracking().Include(b => b.Product).ToListAsync(ct);

        var lowStock = products
            .Where(p => p.IsActive)
            .Select(p => new
            {
                productId = p.ProductId.ToString(),
                brandName = p.BrandName,
                unitOfMeasure = p.UnitOfMeasure,
                saleableQuantity = p.Batches.Where(b => b.IsEligibleForSale(today)).Sum(b => b.QuantityAvailable)
            })
            .Where(x => x.saleableQuantity <= lowStockThreshold)
            .ToList();

        var nearExpiry = batches
            .Where(b => b.Status == BatchStatuses.Available && b.QuantityAvailable > 0m && b.ExpiryDate.HasValue && b.ExpiryDate.Value > today && b.ExpiryDate.Value <= nearCutoff)
            .Select(b => new { batchId = b.BatchId.ToString(), productName = b.Product.BrandName, b.LotNumber, expiryDate = Formatting.Date(b.ExpiryDate!.Value), quantityAvailable = Formatting.Quantity(b.QuantityAvailable) })
            .ToList();

        var blocked = batches
            .Where(b => b.Status is BatchStatuses.Quarantined or BatchStatuses.Recalled or BatchStatuses.Expired || (b.ExpiryDate.HasValue && b.ExpiryDate.Value <= today && b.QuantityAvailable > 0m))
            .Select(b => new { batchId = b.BatchId.ToString(), productName = b.Product.BrandName, b.LotNumber, b.Status, expiryDate = b.ExpiryDate.HasValue ? Formatting.Date(b.ExpiryDate.Value) : null, quantityAvailable = Formatting.Quantity(b.QuantityAvailable), b.ReleaseRequested })
            .ToList();

        var generatedAt = Formatting.Timestamp(DateTime.UtcNow);
        if (countsOnly)
            return new { generatedAt, lowStockCount = lowStock.Count, nearExpiryCount = nearExpiry.Count, blockedCount = blocked.Count };

        var valuation = batches
            .Where(b => b.IsEligibleForSale(today))
            .Sum(b => b.QuantityAvailable * b.UnitCost);

        return new
        {
            generatedAt,
            currencyCode = CurrencyCodes.Egp,
            saleableValuation = Formatting.Money(valuation),
            lowStockCount = lowStock.Count,
            nearExpiryCount = nearExpiry.Count,
            blockedCount = blocked.Count,
            lowStock = lowStock.Select(x => new { x.productId, x.brandName, x.unitOfMeasure, saleableQuantity = Formatting.Quantity(x.saleableQuantity) }),
            nearExpiry,
            blocked
        };
    }

    public async Task<object> GetAdminDashboardAsync(CancellationToken ct)
    {
        const int days = 14;
        var today = CairoClock.TodayInCairo();
        var firstDay = today.AddDays(1 - days);
        var start = CairoClock.StartOfDayUtc(firstDay);
        var end = CairoClock.StartOfDayUtc(today.AddDays(1));

        var sales = await _db.Sales.AsNoTracking()
            .Where(s => s.CreatedAt >= start && s.CreatedAt < end && s.SaleStatus != SaleStatuses.Voided)
            .Select(s => new { At = s.CreatedAt, Amount = s.GrandTotal }).ToListAsync(ct);
        var refunds = await _db.CustomerReturnLines.AsNoTracking()
            .Where(l => l.CustomerReturn.ProcessedAt >= start && l.CustomerReturn.ProcessedAt < end &&
                l.CustomerReturn.ReturnStatus == ReturnStatuses.Completed)
            .Select(l => new { At = l.CustomerReturn.ProcessedAt, Amount = l.RefundAmount }).ToListAsync(ct);

        var netByDay = sales.Concat(refunds.Select(r => new { r.At, Amount = -r.Amount }))
            .GroupBy(x => CairoClock.DateInCairo(x.At))
            .ToDictionary(g => g.Key, g => g.Sum(x => x.Amount));
        var orders = await _db.PurchaseOrders.AsNoTracking()
            .GroupBy(o => o.OrderStatus)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Status, g => g.Count, ct);
        var receivedValue = await _db.GoodsReceiptLines.AsNoTracking()
            .Where(l => l.GoodsReceipt.Status == GoodsReceiptStatuses.Confirmed &&
                l.GoodsReceipt.ReceivedAt >= start && l.GoodsReceipt.ReceivedAt < end)
            .SumAsync(l => l.QuantityReceived * l.Batch.UnitCost, ct);

        var grossSales = sales.Sum(s => s.Amount);
        var totalRefunds = refunds.Sum(r => r.Amount);
        return new
        {
            saleCount = sales.Count,
            grossSales = Formatting.Money(grossSales),
            totalRefunds = Formatting.Money(totalRefunds),
            netSales = Formatting.Money(grossSales - totalRefunds),
            dailyNetSales = Enumerable.Range(0, days).Select(offset =>
            {
                var date = firstDay.AddDays(offset);
                return new { date = Formatting.Date(date), netSales = Formatting.Money(netByDay.GetValueOrDefault(date)) };
            }),
            ordersByStatus = orders,
            receivedValue = Formatting.Money(receivedValue)
        };
    }

    public async Task<object> GetPurchasingReportAsync(DateOnly? from, DateOnly? to, CancellationToken ct, bool details = false, long? supplierId = null)
    {
        ValidateRange(from, to);
        var q = _db.PurchaseOrders.AsNoTracking().Include(po => po.Supplier).Include(po => po.Lines).AsQueryable();
        if (from.HasValue) q = q.Where(po => po.OrderedAt >= from.Value.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc));
        if (to.HasValue) q = q.Where(po => po.OrderedAt <= to.Value.ToDateTime(TimeOnly.MaxValue, DateTimeKind.Utc));

        if (supplierId.HasValue) q = q.Where(o => o.SupplierId == supplierId.Value);
        if (details) q = q.Include(o => o.CreatedByUser).Include(o => o.Lines).ThenInclude(l => l.Product)
            .Include(o => o.GoodsReceipts).ThenInclude(r => r.ReceivedByUser)
            .Include(o => o.GoodsReceipts).ThenInclude(r => r.Lines).ThenInclude(l => l.Batch).ThenInclude(b => b.Product);
        var orders = await q.OrderByDescending(o => o.OrderedAt).ThenByDescending(o => o.PurchaseOrderId).ToListAsync(ct);
        return new
        {
            generatedAt = Formatting.Timestamp(DateTime.UtcNow),
            currencyCode = CurrencyCodes.Egp,
            orders = details ? orders.Select(o => new {
                o.PurchaseOrderId, o.Supplier.SupplierName, o.OrderStatus, orderedAt = Formatting.Timestamp(o.OrderedAt), orderedBy = o.CreatedByUser.FullName,
                o.ExpectedDeliveryDate, o.Reference, o.Notes,
                lines = o.Lines.Select(l => new { l.Product.BrandName, l.QuantityOrdered, l.ExpectedUnitCost, l.LineStatus }),
                receipts = o.GoodsReceipts.Select(r => new { r.GoodsReceiptId, receivedAt = Formatting.Timestamp(r.ReceivedAt), receivedBy = r.ReceivedByUser.FullName,
                    r.SupplierDocumentReference, r.Status, lines = r.Lines.Select(l => new {
                        l.Batch.Product.BrandName, l.Batch.LotNumber, l.Batch.ExpiryDate, l.Batch.UnitCost, l.QuantityReceived, l.DiscrepancyReason }) })
            }) : null,
            totalOrders = orders.Count,
            countsByStatus = orders.GroupBy(o => o.OrderStatus).ToDictionary(g => g.Key, g => g.Count()),
            estimatedOrderValue = Formatting.Money(orders.SelectMany(o => o.Lines).Sum(l => l.QuantityOrdered * l.ExpectedUnitCost))
        };
    }

    public async Task<object> GetSalesReportAsync(DateOnly? from, DateOnly? to, CancellationToken ct, bool details = false)
    {
        ValidateRange(from, to);
        var q = _db.Sales.AsNoTracking().Include(s => s.Payment).Include(s => s.CustomerReturns).ThenInclude(r => r.Lines).AsQueryable();
        if (from.HasValue) q = q.Where(s => s.CreatedAt >= from.Value.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc));
        if (to.HasValue) q = q.Where(s => s.CreatedAt <= to.Value.ToDateTime(TimeOnly.MaxValue, DateTimeKind.Utc));

        if (details) q = q.Include(s => s.Lines).Include(s => s.ProcessedByUser);
        var sales = await q.OrderByDescending(s => s.CreatedAt).ToListAsync(ct);
        var grossSales = sales.Where(s => s.SaleStatus != SaleStatuses.Voided).Sum(s => s.GrandTotal);
        var totalRefunds = sales.SelectMany(s => s.CustomerReturns).SelectMany(r => r.Lines).Sum(l => l.RefundAmount);
        var byPayment = sales
            .Where(s => s.SaleStatus != SaleStatuses.Voided)
            .GroupBy(s => s.Payment.PaymentMethod)
            .ToDictionary(g => g.Key, g => Formatting.Money(g.Sum(x => x.GrandTotal)));

        return new
        {
            generatedAt = Formatting.Timestamp(DateTime.UtcNow),
            currencyCode = CurrencyCodes.Egp,
            sales = details ? sales.Select(s => new { s.SaleId, createdAt = Formatting.Timestamp(s.CreatedAt), s.SaleStatus, processedBy = s.ProcessedByUser.FullName,
                s.Payment.PaymentMethod, s.Payment.PaymentStatus, s.Subtotal, s.GrandTotal,
                lines = s.Lines.Select(l => new { l.SaleLineId, product = l.DescriptionSnapshot, l.Quantity, unitPrice = l.UnitPriceSnapshot, l.LineTotal }),
                returns = s.CustomerReturns.Select(r => new { r.CustomerReturnId, processedAt = Formatting.Timestamp(r.ProcessedAt), r.Reason, r.ReturnStatus,
                    lines = r.Lines.Select(l => new { l.SaleLineId, l.QuantityReturned, l.RefundAmount, l.StockDisposition }) })
            }) : null,
            saleCount = sales.Count,
            grossSales = Formatting.Money(grossSales),
            totalRefunds = Formatting.Money(totalRefunds),
            netSales = Formatting.Money(grossSales - totalRefunds),
            totalsByPaymentMethod = byPayment
        };
    }

    private static void ValidateRange(DateOnly? from, DateOnly? to)
    {
        if (from.HasValue && to.HasValue && from.Value > to.Value)
            throw AppException.Validation("from", "Start date cannot be after end date.");
    }
}

public sealed class UserManagementService
{
    private readonly IPharmacyDbContext _db;
    private readonly IPasswordService _passwords;
    private readonly IAuditService _audit;

    public UserManagementService(IPharmacyDbContext db, IPasswordService passwords, IAuditService audit)
    {
        _db = db;
        _passwords = passwords;
        _audit = audit;
    }

    public async Task<IReadOnlyList<UserDto>> ListAsync(CancellationToken ct)
    {
        var users = await _db.UserAccounts.AsNoTracking().Include(u => u.Role).OrderBy(u => u.Username).ToListAsync(ct);
        return users.Select(Map).ToList();
    }

    public async Task<UserDto> CreateAsync(CreateUserRequest req, long adminUserId, CancellationToken ct)
    {
        var errors = new Dictionary<string, string>();
        if (string.IsNullOrWhiteSpace(req.Username)) errors["username"] = "Username is required.";
        if (string.IsNullOrWhiteSpace(req.FullName)) errors["fullName"] = "Full name is required.";
        if (string.IsNullOrWhiteSpace(req.Password) || req.Password.Length < 8) errors["password"] = "Password must be at least 8 characters.";
        if (!RoleNames.All.Contains(req.Role)) errors["role"] = "Role must be Admin or Pharmacist.";
        if (errors.Count > 0) throw AppException.Validation("Check the highlighted fields.", errors);

        var normUser = req.Username.Trim().ToLowerInvariant();
        if (await _db.UserAccounts.AnyAsync(u => u.Username == normUser, ct))
            throw AppException.Conflict("Username already exists.", "DUPLICATE_USERNAME",
                new Dictionary<string, string> { ["username"] = "Username is already in use." });

        var role = await _db.Roles.FirstAsync(r => r.RoleName == req.Role, ct);
        var now = DateTime.UtcNow;
        var user = new UserAccount
        {
            Username = normUser,
            FullName = req.FullName.Trim(),
            Email = string.IsNullOrWhiteSpace(req.Email) ? null : req.Email.Trim(),
            RoleId = role.RoleId,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };
        user.PasswordHash = _passwords.HashPassword(user, req.Password);

        _db.UserAccounts.Add(user);
        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(adminUserId, "user.created", "user_account", user.UserId.ToString(), details: new { user.Username, role = req.Role }, ct: ct);

        user.Role = role;
        return Map(user);
    }

    public async Task<UserDto> UpdateAsync(long userId, UpdateUserRequest req, long adminUserId, CancellationToken ct)
    {
        var user = await _db.UserAccounts.Include(u => u.Role).FirstOrDefaultAsync(u => u.UserId == userId, ct)
            ?? throw AppException.NotFound("User not found.");

        if (!string.IsNullOrWhiteSpace(req.FullName)) user.FullName = req.FullName.Trim();
        if (req.Email is not null) user.Email = string.IsNullOrWhiteSpace(req.Email) ? null : req.Email.Trim();

        if (!string.IsNullOrWhiteSpace(req.Role) && req.Role != user.Role.RoleName)
        {
            if (!RoleNames.All.Contains(req.Role)) throw AppException.Validation("role", "Invalid role.");
            if (user.Role.RoleName == RoleNames.Admin && await CountActiveAdminsAsync(ct) <= 1)
                throw AppException.Conflict("Cannot remove the last active Admin account.");

            var newRole = await _db.Roles.FirstAsync(r => r.RoleName == req.Role, ct);
            user.RoleId = newRole.RoleId;
            user.Role = newRole;
            await _audit.RecordAsync(adminUserId, "user.role_changed", "user_account", user.UserId.ToString(),
                details: new { newRole = req.Role }, ct: ct);
        }

        var activeStatusChanged = req.IsActive.HasValue && req.IsActive.Value != user.IsActive;
        if (activeStatusChanged)
        {
            if (!req.IsActive.Value && user.Role.RoleName == RoleNames.Admin && await CountActiveAdminsAsync(ct) <= 1)
                throw AppException.Conflict("Cannot deactivate the last active Admin account.");
            user.IsActive = req.IsActive.Value;
        }

        user.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(adminUserId, "user.updated", "user_account", user.UserId.ToString(),
            details: new { user.FullName, user.Email, role = user.Role.RoleName, user.IsActive }, ct: ct);
        if (activeStatusChanged)
            await _audit.RecordAsync(adminUserId, "user.status_changed", "user_account", user.UserId.ToString(),
                details: new { user.IsActive }, ct: ct);
        return Map(user);
    }

    public async Task ResetPasswordAsync(long userId, ResetPasswordRequest req, long adminUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.NewPassword) || req.NewPassword.Length < 8)
            throw AppException.Validation("newPassword", "Password must be at least 8 characters.");

        var user = await _db.UserAccounts.FirstOrDefaultAsync(u => u.UserId == userId, ct)
            ?? throw AppException.NotFound("User not found.");

        user.PasswordHash = _passwords.HashPassword(user, req.NewPassword);
        user.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(adminUserId, "user.password_reset", "user_account", user.UserId.ToString(), ct: ct);
    }

    private Task<int> CountActiveAdminsAsync(CancellationToken ct) =>
        _db.UserAccounts.Include(u => u.Role).CountAsync(u => u.IsActive && u.Role.RoleName == RoleNames.Admin, ct);

    private static UserDto Map(UserAccount u) => new(
        u.UserId.ToString(), u.Username, u.FullName, u.Email, u.Role.RoleName, u.IsActive,
        Formatting.Timestamp(u.CreatedAt), Formatting.Timestamp(u.UpdatedAt));
}
