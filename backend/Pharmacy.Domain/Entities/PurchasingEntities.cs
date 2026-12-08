using Pharmacy.Domain.Constants;

namespace Pharmacy.Domain.Entities;

public sealed class PurchaseOrder
{
    public long PurchaseOrderId { get; set; }
    public long SupplierId { get; set; }
    public long CreatedBy { get; set; }
    public string OrderStatus { get; set; } = PurchaseOrderStatuses.Draft;
    public DateTime OrderedAt { get; set; }
    public DateOnly? ExpectedDeliveryDate { get; set; }
    public string? Reference { get; set; }
    public string? Notes { get; set; }

    public Supplier Supplier { get; set; } = null!;
    public UserAccount CreatedByUser { get; set; } = null!;
    public ICollection<PurchaseOrderLine> Lines { get; set; } = new List<PurchaseOrderLine>();
    public ICollection<GoodsReceipt> GoodsReceipts { get; set; } = new List<GoodsReceipt>();
}

public sealed class PurchaseOrderLine
{
    public long PurchaseOrderLineId { get; set; }
    public long PurchaseOrderId { get; set; }
    public long ProductId { get; set; }
    public decimal QuantityOrdered { get; set; }
    public decimal ExpectedUnitCost { get; set; }
    public string LineStatus { get; set; } = PurchaseOrderLineStatuses.Open;

    public PurchaseOrder PurchaseOrder { get; set; } = null!;
    public Product Product { get; set; } = null!;
    public ICollection<GoodsReceiptLine> GoodsReceiptLines { get; set; } = new List<GoodsReceiptLine>();
}

public sealed class GoodsReceipt
{
    public long GoodsReceiptId { get; set; }
    public long PurchaseOrderId { get; set; }
    public long ReceivedBy { get; set; }
    public string? SupplierDocumentReference { get; set; }
    public DateTime ReceivedAt { get; set; }
    public string Status { get; set; } = GoodsReceiptStatuses.Draft;

    public PurchaseOrder PurchaseOrder { get; set; } = null!;
    public UserAccount ReceivedByUser { get; set; } = null!;
    public ICollection<GoodsReceiptLine> Lines { get; set; } = new List<GoodsReceiptLine>();
}

public sealed class GoodsReceiptLine
{
    public long GoodsReceiptLineId { get; set; }
    public long GoodsReceiptId { get; set; }
    public long PurchaseOrderLineId { get; set; }
    public long BatchId { get; set; }
    public decimal QuantityReceived { get; set; }
    public string? DiscrepancyReason { get; set; }
    public long StockMovementId { get; set; }

    public GoodsReceipt GoodsReceipt { get; set; } = null!;
    public PurchaseOrderLine PurchaseOrderLine { get; set; } = null!;
    public Batch Batch { get; set; } = null!;
    public StockMovement StockMovement { get; set; } = null!;
}
