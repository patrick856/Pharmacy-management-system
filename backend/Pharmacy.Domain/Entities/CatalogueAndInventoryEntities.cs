using Pharmacy.Domain.Constants;

namespace Pharmacy.Domain.Entities;

public sealed class Product
{
    public long ProductId { get; set; }
    public string ProductCode { get; set; } = string.Empty;
    public string? Barcode { get; set; }
    public string BrandName { get; set; } = string.Empty;
    public string? GenericName { get; set; }
    public string? Strength { get; set; }
    public string? DosageForm { get; set; }
    public string? PackSize { get; set; }
    public string UnitOfMeasure { get; set; } = UnitsOfMeasure.Pack;
    public string? Manufacturer { get; set; }
    public string Category { get; set; } = ProductCategories.Medicine;
    public string PrescriptionClass { get; set; } = PrescriptionClasses.Otc;
    public decimal SalePrice { get; set; }
    public string CurrencyCode { get; set; } = CurrencyCodes.Egp;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public ICollection<ProductAlias> Aliases { get; set; } = new List<ProductAlias>();
    public ICollection<Batch> Batches { get; set; } = new List<Batch>();
}

public sealed class ProductAlias
{
    public long AliasId { get; set; }
    public long ProductId { get; set; }
    public string AliasText { get; set; } = string.Empty;
    public string NormalizedAlias { get; set; } = string.Empty;

    public Product Product { get; set; } = null!;
}

public sealed class Supplier
{
    public long SupplierId { get; set; }
    public string SupplierName { get; set; } = string.Empty;
    public string? ContactName { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public string? Address { get; set; }
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; }

    public ICollection<Batch> Batches { get; set; } = new List<Batch>();
    public ICollection<PurchaseOrder> PurchaseOrders { get; set; } = new List<PurchaseOrder>();
}

public sealed class Batch
{
    public long BatchId { get; set; }
    public long ProductId { get; set; }
    public long? SupplierId { get; set; }
    public string LotNumber { get; set; } = string.Empty;
    public DateOnly ReceivedDate { get; set; }
    public DateOnly? ExpiryDate { get; set; }
    public decimal QuantityReceived { get; set; }
    public decimal QuantityAvailable { get; set; }
    public decimal UnitCost { get; set; }
    public string Status { get; set; } = BatchStatuses.Available;
    public bool ReleaseRequested { get; set; }
    public string? ReleaseRequestReason { get; set; }
    public long? ReleaseRequestedBy { get; set; }
    public DateTime? ReleaseRequestedAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    public Product Product { get; set; } = null!;
    public Supplier? Supplier { get; set; }
    public ICollection<StockMovement> StockMovements { get; set; } = new List<StockMovement>();

    public bool IsEligibleForSale(DateOnly todayInCairo) =>
        Status == BatchStatuses.Available
        && QuantityAvailable > 0m
        && (!ExpiryDate.HasValue || ExpiryDate.Value > todayInCairo);

    public void Quarantine()
    {
        Status = BatchStatuses.Quarantined;
        ReleaseRequested = false;
        ReleaseRequestReason = null;
    }
}

public sealed class StockMovement
{
    public long MovementId { get; set; }
    public long BatchId { get; set; }
    public long UserId { get; set; }
    public string MovementType { get; set; } = string.Empty;
    public decimal QuantityDelta { get; set; }
    public string? Reason { get; set; }
    public DateTime OccurredAt { get; set; }
    public string? SourceType { get; set; }
    public string? SourceId { get; set; }

    public Batch Batch { get; set; } = null!;
    public UserAccount User { get; set; } = null!;
}
