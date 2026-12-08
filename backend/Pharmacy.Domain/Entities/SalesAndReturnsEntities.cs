using Pharmacy.Domain.Constants;

namespace Pharmacy.Domain.Entities;

public sealed class Customer
{
    public long CustomerId { get; set; }
    public string? DisplayName { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public DateTime CreatedAt { get; set; }
}

public sealed class Sale
{
    public long SaleId { get; set; }
    public long ProcessedBy { get; set; }
    public string SaleStatus { get; set; } = SaleStatuses.Completed;
    public DateTime CreatedAt { get; set; }
    public decimal Subtotal { get; set; }
    public decimal GrandTotal { get; set; }
    public string CurrencyCode { get; set; } = CurrencyCodes.Egp;
    public long? CustomerId { get; set; }

    public UserAccount ProcessedByUser { get; set; } = null!;
    public Customer? Customer { get; set; }
    public Payment Payment { get; set; } = null!;
    public ICollection<SaleLine> Lines { get; set; } = new List<SaleLine>();
    public ICollection<CustomerReturn> CustomerReturns { get; set; } = new List<CustomerReturn>();
}

public sealed class SaleLine
{
    public long SaleLineId { get; set; }
    public long SaleId { get; set; }
    public long ProductId { get; set; }
    public decimal Quantity { get; set; }
    public decimal UnitPriceSnapshot { get; set; }
    public decimal LineTotal { get; set; }
    public string DescriptionSnapshot { get; set; } = string.Empty;

    public Sale Sale { get; set; } = null!;
    public Product Product { get; set; } = null!;
    public ICollection<SaleBatchAllocation> Allocations { get; set; } = new List<SaleBatchAllocation>();
    public ICollection<CustomerReturnLine> ReturnLines { get; set; } = new List<CustomerReturnLine>();
}

public sealed class Payment
{
    public long PaymentId { get; set; }
    public long SaleId { get; set; }
    public string PaymentMethod { get; set; } = PaymentMethods.Cash;
    public decimal Amount { get; set; }
    public string PaymentStatus { get; set; } = PaymentStatuses.Completed;
    public DateTime RecordedAt { get; set; }
    public string? Reference { get; set; }

    public Sale Sale { get; set; } = null!;
}

public sealed class SaleBatchAllocation
{
    public long SaleBatchAllocationId { get; set; }
    public long SaleLineId { get; set; }
    public long BatchId { get; set; }
    public decimal QuantityAllocated { get; set; }
    public long StockMovementId { get; set; }

    public SaleLine SaleLine { get; set; } = null!;
    public Batch Batch { get; set; } = null!;
    public StockMovement StockMovement { get; set; } = null!;
}

public sealed class CustomerReturn
{
    public long CustomerReturnId { get; set; }
    public long SaleId { get; set; }
    public long ProcessedBy { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string ReturnStatus { get; set; } = ReturnStatuses.Completed;
    public DateTime ProcessedAt { get; set; }

    public Sale Sale { get; set; } = null!;
    public UserAccount ProcessedByUser { get; set; } = null!;
    public ICollection<CustomerReturnLine> Lines { get; set; } = new List<CustomerReturnLine>();
}

public sealed class CustomerReturnLine
{
    public long CustomerReturnLineId { get; set; }
    public long CustomerReturnId { get; set; }
    public long SaleLineId { get; set; }
    public decimal QuantityReturned { get; set; }
    public decimal RefundAmount { get; set; }
    public string StockDisposition { get; set; } = StockDispositions.Quarantine;
    public long? BatchId { get; set; }
    public long? StockMovementId { get; set; }

    public CustomerReturn CustomerReturn { get; set; } = null!;
    public SaleLine SaleLine { get; set; } = null!;
    public Batch? Batch { get; set; }
    public StockMovement? StockMovement { get; set; }
}

public sealed class SupplierReturn
{
    public long SupplierReturnId { get; set; }
    public long SupplierId { get; set; }
    public long ProcessedBy { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string ReturnStatus { get; set; } = ReturnStatuses.Completed;
    public DateTime ProcessedAt { get; set; }

    public Supplier Supplier { get; set; } = null!;
    public UserAccount ProcessedByUser { get; set; } = null!;
    public ICollection<SupplierReturnLine> Lines { get; set; } = new List<SupplierReturnLine>();
}

public sealed class SupplierReturnLine
{
    public long SupplierReturnLineId { get; set; }
    public long SupplierReturnId { get; set; }
    public long BatchId { get; set; }
    public decimal QuantityReturned { get; set; }
    public long StockMovementId { get; set; }

    public SupplierReturn SupplierReturn { get; set; } = null!;
    public Batch Batch { get; set; } = null!;
    public StockMovement StockMovement { get; set; } = null!;
}
