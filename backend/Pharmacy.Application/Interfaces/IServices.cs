using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Pharmacy.Domain.Entities;
using Pharmacy.Domain.Search;

namespace Pharmacy.Application.Interfaces;

public interface IPharmacyDbContext
{
    DbSet<Role> Roles { get; }
    DbSet<UserAccount> UserAccounts { get; }
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<IdempotencyRecord> IdempotencyRecords { get; }
    DbSet<Product> Products { get; }
    DbSet<ProductAlias> ProductAliases { get; }
    DbSet<Supplier> Suppliers { get; }
    DbSet<Batch> Batches { get; }
    DbSet<StockMovement> StockMovements { get; }
    DbSet<PurchaseOrder> PurchaseOrders { get; }
    DbSet<PurchaseOrderLine> PurchaseOrderLines { get; }
    DbSet<GoodsReceipt> GoodsReceipts { get; }
    DbSet<GoodsReceiptLine> GoodsReceiptLines { get; }
    DbSet<Customer> Customers { get; }
    DbSet<Sale> Sales { get; }
    DbSet<SaleLine> SaleLines { get; }
    DbSet<Payment> Payments { get; }
    DbSet<SaleBatchAllocation> SaleBatchAllocations { get; }
    DbSet<CustomerReturn> CustomerReturns { get; }
    DbSet<CustomerReturnLine> CustomerReturnLines { get; }
    DbSet<SupplierReturn> SupplierReturns { get; }
    DbSet<SupplierReturnLine> SupplierReturnLines { get; }
    DbSet<Patient> Patients { get; }
    DbSet<Prescriber> Prescribers { get; }
    DbSet<Prescription> Prescriptions { get; }
    DbSet<PrescriptionLine> PrescriptionLines { get; }
    DbSet<Dispense> Dispenses { get; }
    DbSet<DispenseLine> DispenseLines { get; }
    DbSet<DispenseBatchAllocation> DispenseBatchAllocations { get; }

    DatabaseFacade Database { get; }
    Task<int> SaveChangesAsync(CancellationToken ct = default);
}

public interface IAvlProductIndex
{
    Task RebuildFromDatabaseAsync(IPharmacyDbContext db, CancellationToken ct = default);
    void UpsertProduct(Product product);
    void RemoveProduct(long productId, IEnumerable<string> keys);
    AvlLookupResult SearchPrefixOrSuccessor(string query);
    (int KeyCount, int TreeHeight, bool IsBalanced) GetStats();
}

public interface IPasswordService
{
    string HashPassword(UserAccount user, string password);
    bool VerifyPassword(UserAccount user, string password);
}

public interface IAuditService
{
    Task RecordAsync(
        long actorUserId,
        string action,
        string targetType,
        string targetId,
        string? reason = null,
        object? details = null,
        CancellationToken ct = default);
}

public interface IIdempotencyService
{
    Task<(bool Found, int StatusCode, string? ResponseBody)> BeginAsync(
        string? idempotencyKey,
        string operation,
        object requestPayload,
        CancellationToken ct = default);

    Task StoreAsync(
        string idempotencyKey,
        string operation,
        object requestPayload,
        int statusCode,
        object responsePayload,
        CancellationToken ct = default);

    Task ReleaseAsync(string idempotencyKey, string operation, CancellationToken ct = default);
}
