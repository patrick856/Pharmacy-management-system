namespace Pharmacy.Application.DTOs;

// Auth & Users
public sealed record LoginRequest(string Username, string Password);
public sealed record CurrentUserDto(string Id, string Username, string FullName, string Role);
public sealed record LoginResponseDto(CurrentUserDto User);

public sealed record UserDto(
    string Id,
    string Username,
    string FullName,
    string? Email,
    string Role,
    bool IsActive,
    string CreatedAt,
    string UpdatedAt);

public sealed record CreateUserRequest(
    string Username,
    string FullName,
    string? Email,
    string Role,
    string Password);

public sealed record UpdateUserRequest(
    string? FullName,
    string? Email,
    string? Role,
    bool? IsActive);

public sealed record ResetPasswordRequest(string NewPassword);

// Products & Search
public sealed record ProductAliasDto(string Id, string AliasText, string NormalizedAlias);

public sealed record ProductSummaryDto(
    string Id,
    string ProductCode,
    string? Barcode,
    string BrandName,
    string? GenericName,
    string? Strength,
    string? DosageForm,
    string? PackSize,
    string UnitOfMeasure,
    string? Manufacturer,
    string Category,
    string PrescriptionClass,
    string SalePrice,
    string CurrencyCode,
    bool IsActive,
    string SaleableQuantity,
    string Availability,
    IReadOnlyList<string> Aliases,
    string? SearchMatchType = null);

public sealed record ProductSearchResponseDto(
    IReadOnlyList<ProductSummaryDto> Items,
    string Mode,
    int? AvlComparisons,
    int? AvlTreeHeight,
    int? AvlIndexedKeys,
    int? AvlPrefixChecks = null);

public sealed record CreateProductRequest(
    string ProductCode,
    string? Barcode,
    string BrandName,
    string? GenericName,
    string? Strength,
    string? DosageForm,
    string? PackSize,
    string UnitOfMeasure,
    string? Manufacturer,
    string Category,
    string PrescriptionClass,
    string SalePrice,
    IReadOnlyList<string>? Aliases);

public sealed record UpdateProductRequest(
    string? Barcode,
    string? BrandName,
    string? GenericName,
    string? Strength,
    string? DosageForm,
    string? PackSize,
    string? UnitOfMeasure,
    string? Manufacturer,
    string? Category,
    string? PrescriptionClass,
    string? SalePrice,
    IReadOnlyList<string>? Aliases);

// Suppliers & Purchasing
public sealed record SupplierDto(
    string Id,
    string SupplierName,
    string? ContactName,
    string? Phone,
    string? Email,
    string? Address,
    bool IsActive,
    string CreatedAt);

public sealed record CreateSupplierRequest(
    string SupplierName,
    string? ContactName,
    string? Phone,
    string? Email,
    string? Address);

public sealed record UpdateSupplierRequest(
    string? SupplierName,
    string? ContactName,
    string? Phone,
    string? Email,
    string? Address,
    bool? IsActive);

public sealed record PurchaseOrderLineInput(string ProductId, string QuantityOrdered, string? ExpectedUnitCost = null);

public sealed record CreatePurchaseOrderRequest(
    string SupplierId,
    string? ExpectedDeliveryDate,
    string? Reference,
    string? Notes,
    IReadOnlyList<PurchaseOrderLineInput> Lines);

public sealed record UpdatePurchaseOrderRequest(
    string? ExpectedDeliveryDate,
    string? Reference,
    string? Notes,
    IReadOnlyList<PurchaseOrderLineInput>? Lines);

public sealed record CancelWithReasonRequest(string Reason);

public sealed record PurchaseOrderLineDto(
    string Id,
    string ProductId,
    string ProductName,
    string UnitOfMeasure,
    string QuantityOrdered,
    string QuantityReceived,
    string QuantityRemaining,
    string ExpectedUnitCost,
    string LineStatus);

public sealed record PurchaseOrderDto(
    string Id,
    string SupplierId,
    string SupplierName,
    string OrderStatus,
    string OrderedAt,
    string? ExpectedDeliveryDate,
    string? Reference,
    string? Notes,
    IReadOnlyList<PurchaseOrderLineDto> Lines);

public sealed record CreateGoodsReceiptRequest(string? SupplierDocumentReference);

public sealed record ConfirmGoodsReceiptLineInput(
    string PurchaseOrderLineId,
    string ProductId,
    string? LotNumber,
    string ReceivedDate,
    string? ExpiryDate,
    string QuantityReceived,
    string UnitCost,
    string? DiscrepancyReason,
    bool QuarantineOnReceipt = false);

public sealed record ConfirmGoodsReceiptRequest(IReadOnlyList<ConfirmGoodsReceiptLineInput> Lines);

public sealed record GoodsReceiptLineDto(
    string Id,
    string PurchaseOrderLineId,
    string BatchId,
    string LotNumber,
    string? ExpiryDate,
    string QuantityReceived,
    string? DiscrepancyReason,
    string StockMovementId);

public sealed record GoodsReceiptDto(
    string Id,
    string PurchaseOrderId,
    string? SupplierDocumentReference,
    string ReceivedAt,
    string Status,
    IReadOnlyList<GoodsReceiptLineDto> Lines);

// Batches & Stock
public sealed record BatchDto(
    string Id,
    string ProductId,
    string ProductName,
    string UnitOfMeasure,
    string? SupplierId,
    string? SupplierName,
    string LotNumber,
    string ReceivedDate,
    string? ExpiryDate,
    string QuantityReceived,
    string QuantityAvailable,
    string? UnitCost,
    string Status,
    bool IsSaleable,
    bool ReleaseRequested,
    string? ReleaseRequestReason,
    string CreatedAt);

public sealed record StockMovementDto(
    string Id,
    string BatchId,
    string ActorName,
    string MovementType,
    string QuantityDelta,
    string? Reason,
    string OccurredAt,
    string? SourceType,
    string? SourceId);

public sealed record CreateStockAdjustmentRequest(
    string BatchId,
    string? QuantityDelta,
    string? CountedQuantity,
    string? MovementType,
    string Reason);

public sealed record BatchActionReasonRequest(string Reason);
public sealed record BatchReleaseRequest(string? Reason = null);

public sealed record SupplierReturnLineInput(string BatchId, string QuantityReturned);
public sealed record CreateSupplierReturnRequest(string SupplierId, string Reason, IReadOnlyList<SupplierReturnLineInput> Lines);

public sealed record SupplierReturnDto(
    string Id,
    string SupplierId,
    string Reason,
    string ReturnStatus,
    string ProcessedAt,
    IReadOnlyList<object> Lines);

// Sales & Customer Returns
public sealed record CheckoutLineInput(string ProductId, string Quantity);
public sealed record CheckoutRequest(string? CustomerId, IReadOnlyList<CheckoutLineInput> Lines, string PaymentMethod);

public sealed record BatchAllocationSummaryDto(string BatchId, string LotNumber, string? ExpiryDate, string QuantityAllocated);

public sealed record SaleLineDto(
    string Id,
    string ProductId,
    string DescriptionSnapshot,
    string Quantity,
    string UnitPriceSnapshot,
    string LineTotal,
    IReadOnlyList<BatchAllocationSummaryDto> Allocations);

public sealed record SaleDto(
    string Id,
    string ProcessedByName,
    string SaleStatus,
    string CreatedAt,
    string Subtotal,
    string GrandTotal,
    string CurrencyCode,
    string PaymentMethod,
    string PaymentStatus,
    IReadOnlyList<SaleLineDto> Lines,
    IReadOnlyList<CustomerReturnDto> Returns);

public sealed record CustomerReturnLineInput(
    string SaleLineId,
    string QuantityReturned,
    string RefundAmount,
    string StockDisposition,
    string? BatchId);

public sealed record CreateCustomerReturnRequest(
    string Reason,
    IReadOnlyList<CustomerReturnLineInput> Lines);

public sealed record CustomerReturnLineDto(
    string Id,
    string SaleLineId,
    string QuantityReturned,
    string RefundAmount,
    string StockDisposition,
    string? BatchId);

public sealed record CustomerReturnDto(
    string Id,
    string SaleId,
    string Reason,
    string ReturnStatus,
    string ProcessedAt,
    IReadOnlyList<CustomerReturnLineDto> Lines);

// Prescriptions & Dispensing
public sealed record PatientInput(string DisplayName, string? DateOfBirth);

public sealed record CreatePrescriptionLineInput(
    string? ProductId,
    string? PrescribedItemText,
    string? DirectionsText,
    string QuantityPrescribed);

public sealed record CreatePrescriptionRequest(
    PatientInput Patient,
    string? PrescriberId,
    string? IssueDate,
    string? Source,
    IReadOnlyList<CreatePrescriptionLineInput> Lines);

public sealed record UpdatePrescriptionRequest(
    string? IssueDate,
    string? Source,
    IReadOnlyList<CreatePrescriptionLineInput>? Lines);

public sealed record ReviewPrescriptionRequest(string Outcome, string? Note);

public sealed record DispenseLineInput(
    string PrescriptionLineId,
    string ProductId,
    string QuantityDispensed);

public sealed record CreateDispenseRequest(
    string? Notes,
    IReadOnlyList<DispenseLineInput> Lines);

public sealed record PrescriptionLineDto(
    string Id,
    string? ProductId,
    string PrescribedItemText,
    string DirectionsText,
    string QuantityPrescribed,
    string QuantityDispensed,
    string QuantityRemaining,
    string LineStatus);

public sealed record DispenseSummaryDto(
    string Id,
    string DispensedByName,
    string DispenseStatus,
    string DispensedAt,
    string? Notes,
    IReadOnlyList<object> Lines);

public sealed record PrescriptionDetailDto(
    string Id,
    string PatientName,
    string? PatientDateOfBirth,
    string? PrescriberName,
    string? IssueDate,
    string Source,
    string PrescriptionStatus,
    string CreatedAt,
    string? ReviewedAt,
    string? ReviewNote,
    IReadOnlyList<string> Flags,
    IReadOnlyList<PrescriptionLineDto> Lines,
    IReadOnlyList<DispenseSummaryDto> Dispenses);

public sealed record PrescriptionAggregateQueueDto(
    int TotalCount,
    IDictionary<string, int> CountsByStatus);

// Reports & Audit
public sealed record AuditLogDto(
    string Id,
    string ActorUserId,
    string ActorName,
    string Action,
    string TargetType,
    string TargetId,
    string? Reason,
    string OccurredAt,
    string? Details);
