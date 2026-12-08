using Microsoft.EntityFrameworkCore;
using Pharmacy.Application.Common;
using Pharmacy.Application.DTOs;
using Pharmacy.Application.Interfaces;
using Pharmacy.Domain.Constants;
using Pharmacy.Domain.Entities;

namespace Pharmacy.Application.Services;

public sealed class PurchasingService
{
    private readonly IPharmacyDbContext _db;
    private readonly IAuditService _audit;

    public PurchasingService(IPharmacyDbContext db, IAuditService audit)
    {
        _db = db;
        _audit = audit;
    }

    public async Task<IReadOnlyList<SupplierDto>> ListSuppliersAsync(string? q, bool? activeOnly, CancellationToken ct)
    {
        IQueryable<Supplier> query = _db.Suppliers.AsNoTracking();
        if (activeOnly == true) query = query.Where(s => s.IsActive);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(s => EF.Functions.Like(s.SupplierName, $"%{term}%"));
        }

        var list = await query.OrderBy(s => s.SupplierName).ToListAsync(ct);
        return list.Select(MapSupplier).ToList();
    }

    public async Task<SupplierDto> CreateSupplierAsync(CreateSupplierRequest req, long actorUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.SupplierName))
            throw AppException.Validation("supplierName", "Supplier name is required.");

        var supplier = new Supplier
        {
            SupplierName = req.SupplierName.Trim(),
            ContactName = string.IsNullOrWhiteSpace(req.ContactName) ? null : req.ContactName.Trim(),
            Phone = string.IsNullOrWhiteSpace(req.Phone) ? null : req.Phone.Trim(),
            Email = string.IsNullOrWhiteSpace(req.Email) ? null : req.Email.Trim(),
            Address = string.IsNullOrWhiteSpace(req.Address) ? null : req.Address.Trim(),
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };
        _db.Suppliers.Add(supplier);
        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(actorUserId, "supplier.created", "supplier", supplier.SupplierId.ToString(), ct: ct);
        return MapSupplier(supplier);
    }

    public async Task<SupplierDto> UpdateSupplierAsync(long supplierId, UpdateSupplierRequest req, long actorUserId, CancellationToken ct)
    {
        var supplier = await _db.Suppliers.FirstOrDefaultAsync(s => s.SupplierId == supplierId, ct)
            ?? throw AppException.NotFound("Supplier not found.");

        if (!string.IsNullOrWhiteSpace(req.SupplierName)) supplier.SupplierName = req.SupplierName.Trim();
        if (req.ContactName is not null) supplier.ContactName = string.IsNullOrWhiteSpace(req.ContactName) ? null : req.ContactName.Trim();
        if (req.Phone is not null) supplier.Phone = string.IsNullOrWhiteSpace(req.Phone) ? null : req.Phone.Trim();
        if (req.Email is not null) supplier.Email = string.IsNullOrWhiteSpace(req.Email) ? null : req.Email.Trim();
        if (req.Address is not null) supplier.Address = string.IsNullOrWhiteSpace(req.Address) ? null : req.Address.Trim();
        if (req.IsActive.HasValue) supplier.IsActive = req.IsActive.Value;

        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(actorUserId, "supplier.updated", "supplier", supplier.SupplierId.ToString(), ct: ct);
        return MapSupplier(supplier);
    }

    public async Task<(IReadOnlyList<PurchaseOrderDto> Items, PagedMeta Meta)> ListPurchaseOrdersAsync(
        string? status, long? supplierId, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        IQueryable<PurchaseOrder> q = _db.PurchaseOrders.AsNoTracking()
            .Include(po => po.Supplier)
            .Include(po => po.Lines).ThenInclude(l => l.Product)
            .Include(po => po.Lines).ThenInclude(l => l.GoodsReceiptLines);

        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(po => po.OrderStatus == status);
        if (supplierId.HasValue) q = q.Where(po => po.SupplierId == supplierId.Value);

        int total = await q.CountAsync(ct);
        var list = await q.OrderByDescending(po => po.OrderedAt)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return (list.Select(MapOrder).ToList(), new PagedMeta(page, pageSize, total));
    }

    public async Task<PurchaseOrderDto> GetPurchaseOrderAsync(long orderId, CancellationToken ct)
    {
        var po = await _db.PurchaseOrders.AsNoTracking()
            .Include(x => x.Supplier)
            .Include(x => x.Lines).ThenInclude(l => l.Product)
            .Include(x => x.Lines).ThenInclude(l => l.GoodsReceiptLines)
            .FirstOrDefaultAsync(x => x.PurchaseOrderId == orderId, ct)
            ?? throw AppException.NotFound("Purchase order not found.");

        return MapOrder(po);
    }

    public async Task<PurchaseOrderDto> CreatePurchaseOrderAsync(CreatePurchaseOrderRequest req, long actorUserId, CancellationToken ct)
    {
        if (!Formatting.TryParseLong(req.SupplierId, out var supplierId))
            throw AppException.Validation("supplierId", "Valid supplier is required.");
        if (req.Lines is null || req.Lines.Count == 0)
            throw AppException.Validation("lines", "At least one product line is required.");

        var supplier = await _db.Suppliers.FirstOrDefaultAsync(s => s.SupplierId == supplierId && s.IsActive, ct)
            ?? throw AppException.Validation("supplierId", "Active supplier not found.");

        DateOnly? expectedDate = null;
        if (!string.IsNullOrWhiteSpace(req.ExpectedDeliveryDate))
        {
            if (!DateOnly.TryParse(req.ExpectedDeliveryDate, out var parsedDate))
                throw AppException.Validation("expectedDeliveryDate", "Expected delivery date must use YYYY-MM-DD.");
            expectedDate = parsedDate;
        }

        var po = new PurchaseOrder
        {
            SupplierId = supplier.SupplierId,
            CreatedBy = actorUserId,
            OrderStatus = PurchaseOrderStatuses.Draft,
            OrderedAt = DateTime.UtcNow,
            ExpectedDeliveryDate = expectedDate,
            Reference = string.IsNullOrWhiteSpace(req.Reference) ? null : req.Reference.Trim(),
            Notes = string.IsNullOrWhiteSpace(req.Notes) ? null : req.Notes.Trim()
        };

        foreach (var line in req.Lines)
        {
            if (!Formatting.TryParseLong(line.ProductId, out var productId))
                throw AppException.Validation("lines", "Invalid product ID.");
            if (!Formatting.TryParseDecimal(line.QuantityOrdered, out var qty) || qty <= 0m)
                throw AppException.Validation("lines", "Quantity ordered must be positive.");
            if (!Formatting.TryParseDecimal(line.ExpectedUnitCost, out var cost) || cost < 0m)
                throw AppException.Validation("lines", "Expected unit cost must be non-negative.");

            var product = await _db.Products.FirstOrDefaultAsync(p => p.ProductId == productId && p.IsActive, ct)
                ?? throw AppException.Validation("lines", $"Active product {productId} not found.");

            po.Lines.Add(new PurchaseOrderLine
            {
                ProductId = product.ProductId,
                QuantityOrdered = qty,
                ExpectedUnitCost = decimal.Round(cost, 2, MidpointRounding.AwayFromZero),
                LineStatus = PurchaseOrderLineStatuses.Open
            });
        }

        _db.PurchaseOrders.Add(po);
        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(actorUserId, "purchase_order.created", "purchase_order", po.PurchaseOrderId.ToString(), ct: ct);
        return await GetPurchaseOrderAsync(po.PurchaseOrderId, ct);
    }

    public async Task<PurchaseOrderDto> SubmitPurchaseOrderAsync(long orderId, long actorUserId, CancellationToken ct)
    {
        var po = await _db.PurchaseOrders.Include(x => x.Lines).FirstOrDefaultAsync(x => x.PurchaseOrderId == orderId, ct)
            ?? throw AppException.NotFound("Purchase order not found.");

        if (po.OrderStatus != PurchaseOrderStatuses.Draft)
            throw AppException.Conflict("Only draft purchase orders can be submitted.");

        po.OrderStatus = PurchaseOrderStatuses.Submitted;
        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(actorUserId, "purchase_order.submitted", "purchase_order", po.PurchaseOrderId.ToString(), ct: ct);
        return await GetPurchaseOrderAsync(orderId, ct);
    }

    public async Task<PurchaseOrderDto> UpdatePurchaseOrderAsync(long orderId, UpdatePurchaseOrderRequest req, long actorUserId, CancellationToken ct)
    {
        var po = await _db.PurchaseOrders.Include(x => x.Lines).FirstOrDefaultAsync(x => x.PurchaseOrderId == orderId, ct)
            ?? throw AppException.NotFound("Purchase order not found.");
        if (po.OrderStatus != PurchaseOrderStatuses.Draft)
            throw AppException.Conflict("Only draft purchase orders can be edited.");

        if (req.ExpectedDeliveryDate is not null)
        {
            if (string.IsNullOrWhiteSpace(req.ExpectedDeliveryDate)) po.ExpectedDeliveryDate = null;
            else if (DateOnly.TryParseExact(req.ExpectedDeliveryDate, "yyyy-MM-dd", out var date)) po.ExpectedDeliveryDate = date;
            else throw AppException.Validation("expectedDeliveryDate", "Expected delivery date must use YYYY-MM-DD.");
        }
        if (req.Reference is not null) po.Reference = string.IsNullOrWhiteSpace(req.Reference) ? null : req.Reference.Trim();
        if (req.Notes is not null) po.Notes = string.IsNullOrWhiteSpace(req.Notes) ? null : req.Notes.Trim();

        if (req.Lines is not null)
        {
            if (req.Lines.Count == 0) throw AppException.Validation("lines", "At least one product line is required.");
            _db.PurchaseOrderLines.RemoveRange(po.Lines);
            po.Lines.Clear();
            foreach (var input in req.Lines)
            {
                if (!Formatting.TryParseLong(input.ProductId, out var productId)) throw AppException.Validation("lines", "Invalid product ID.");
                if (!Formatting.TryParseDecimal(input.QuantityOrdered, out var quantity) || quantity <= 0m)
                    throw AppException.Validation("lines", "Quantity ordered must be positive.");
                if (!Formatting.TryParseDecimal(input.ExpectedUnitCost, out var cost) || cost < 0m)
                    throw AppException.Validation("lines", "Expected unit cost must be non-negative.");
                var product = await _db.Products.FirstOrDefaultAsync(p => p.ProductId == productId && p.IsActive, ct)
                    ?? throw AppException.Validation("lines", $"Active product {productId} not found.");
                po.Lines.Add(new PurchaseOrderLine
                {
                    PurchaseOrderId = po.PurchaseOrderId,
                    ProductId = product.ProductId,
                    QuantityOrdered = quantity,
                    ExpectedUnitCost = decimal.Round(cost, 2, MidpointRounding.AwayFromZero),
                    LineStatus = PurchaseOrderLineStatuses.Open
                });
            }
        }

        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(actorUserId, "purchase_order.updated", "purchase_order", po.PurchaseOrderId.ToString(), ct: ct);
        return await GetPurchaseOrderAsync(orderId, ct);
    }

    public async Task<PurchaseOrderDto> CancelPurchaseOrderAsync(long orderId, string reason, long actorUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(reason))
            throw AppException.Validation("reason", "Cancellation reason is required.");

        var po = await _db.PurchaseOrders.Include(x => x.Lines).FirstOrDefaultAsync(x => x.PurchaseOrderId == orderId, ct)
            ?? throw AppException.NotFound("Purchase order not found.");

        if (po.OrderStatus is not (PurchaseOrderStatuses.Draft or PurchaseOrderStatuses.Submitted))
            throw AppException.Conflict("Only draft or submitted purchase orders can be cancelled.");

        po.OrderStatus = PurchaseOrderStatuses.Cancelled;
        foreach (var line in po.Lines) line.LineStatus = PurchaseOrderLineStatuses.Cancelled;
        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(actorUserId, "purchase_order.cancelled", "purchase_order", po.PurchaseOrderId.ToString(), reason.Trim(), ct: ct);
        return await GetPurchaseOrderAsync(orderId, ct);
    }

    public async Task<GoodsReceiptDto> CreateDraftReceiptAsync(long orderId, CreateGoodsReceiptRequest req, long actorUserId, CancellationToken ct)
    {
        var po = await _db.PurchaseOrders.FirstOrDefaultAsync(x => x.PurchaseOrderId == orderId, ct)
            ?? throw AppException.NotFound("Purchase order not found.");

        if (po.OrderStatus is not (PurchaseOrderStatuses.Submitted or PurchaseOrderStatuses.PartiallyReceived))
            throw AppException.Conflict("Goods can only be received against submitted or partially received purchase orders.");

        var receipt = new GoodsReceipt
        {
            PurchaseOrderId = po.PurchaseOrderId,
            ReceivedBy = actorUserId,
            SupplierDocumentReference = string.IsNullOrWhiteSpace(req.SupplierDocumentReference) ? null : req.SupplierDocumentReference.Trim(),
            ReceivedAt = DateTime.UtcNow,
            Status = GoodsReceiptStatuses.Draft
        };
        _db.GoodsReceipts.Add(receipt);
        await _db.SaveChangesAsync(ct);
        return MapReceipt(receipt);
    }

    public async Task<GoodsReceiptDto> ConfirmReceiptAsync(long receiptId, ConfirmGoodsReceiptRequest req, long actorUserId, CancellationToken ct)
    {
        if (req.Lines is null || req.Lines.Count == 0)
            throw AppException.Validation("lines", "At least one receipt line is required.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var receipt = await _db.GoodsReceipts
                .Include(r => r.PurchaseOrder).ThenInclude(po => po.Lines).ThenInclude(l => l.GoodsReceiptLines)
                .FirstOrDefaultAsync(r => r.GoodsReceiptId == receiptId, ct)
                ?? throw AppException.NotFound("Goods receipt not found.");

            if (receipt.Status != GoodsReceiptStatuses.Draft)
                throw AppException.Conflict("Only draft goods receipts can be confirmed.");

            var po = receipt.PurchaseOrder;
            var now = DateTime.UtcNow;
            foreach (var input in req.Lines)
            {
                if (!Formatting.TryParseLong(input.PurchaseOrderLineId, out var poLineId))
                    throw AppException.Validation("lines", "Invalid purchaseOrderLineId.");
                if (!Formatting.TryParseLong(input.ProductId, out var productId))
                    throw AppException.Validation("lines", "Invalid productId.");
                if (!Formatting.TryParseDecimal(input.QuantityReceived, out var qty) || qty <= 0m)
                    throw AppException.Validation("quantityReceived", "Quantity received must be positive.");
                if (!Formatting.TryParseDecimal(input.UnitCost, out var unitCost) || unitCost < 0m)
                    throw AppException.Validation("unitCost", "Unit cost must be non-negative.");
                if (string.IsNullOrWhiteSpace(input.LotNumber))
                    throw AppException.Validation("lotNumber", "Lot number is required.");
                if (!DateOnly.TryParse(input.ReceivedDate, out var receivedDate))
                    throw AppException.Validation("receivedDate", "Received date must be YYYY-MM-DD.");

                var poLine = po.Lines.FirstOrDefault(l => l.PurchaseOrderLineId == poLineId)
                    ?? throw AppException.Validation("purchaseOrderLineId", "Purchase order line does not belong to this order.");
                if (poLine.ProductId != productId)
                    throw AppException.Validation("productId", "Receipt product does not match the purchase order line.");
                var alreadyReceived = poLine.GoodsReceiptLines.Sum(l => l.QuantityReceived);
                if (alreadyReceived + qty > poLine.QuantityOrdered)
                    throw AppException.Conflict("Received quantity cannot exceed the remaining purchase order quantity.");

                var product = await _db.Products.FirstOrDefaultAsync(p => p.ProductId == productId, ct)
                    ?? throw AppException.NotFound("Product not found.");

                DateOnly? expiryDate = null;
                if (!string.IsNullOrWhiteSpace(input.ExpiryDate))
                {
                    if (!DateOnly.TryParse(input.ExpiryDate, out var parsedExpiry))
                        throw AppException.Validation("expiryDate", "Expiry date must be YYYY-MM-DD.");
                    if (parsedExpiry <= receivedDate)
                        throw AppException.Validation("expiryDate", "Expiry date must be after received date.");
                    expiryDate = parsedExpiry;
                }
                else if (product.Category == ProductCategories.Medicine)
                {
                    throw AppException.Validation("expiryDate", "Expiry date is required for medicine batches.");
                }

                var lot = input.LotNumber.Trim();
                var batch = await _db.Batches.FirstOrDefaultAsync(b =>
                    b.ProductId == productId &&
                    b.SupplierId == po.SupplierId &&
                    b.LotNumber == lot &&
                    b.ExpiryDate == expiryDate, ct);

                if (batch is null)
                {
                    batch = new Batch
                    {
                        ProductId = productId,
                        SupplierId = po.SupplierId,
                        LotNumber = lot,
                        ReceivedDate = receivedDate,
                        ExpiryDate = expiryDate,
                        QuantityReceived = qty,
                        QuantityAvailable = qty,
                        UnitCost = decimal.Round(unitCost, 2, MidpointRounding.AwayFromZero),
                        Status = input.QuarantineOnReceipt ? BatchStatuses.Quarantined : BatchStatuses.Available,
                        CreatedAt = now
                    };
                    _db.Batches.Add(batch);
                    await _db.SaveChangesAsync(ct);
                }
                else
                {
                    batch.QuantityReceived += qty;
                    batch.QuantityAvailable += qty;
                    if (input.QuarantineOnReceipt) batch.Status = BatchStatuses.Quarantined;
                }

                var movement = new StockMovement
                {
                    BatchId = batch.BatchId,
                    UserId = actorUserId,
                    MovementType = StockMovementTypes.Receipt,
                    QuantityDelta = qty,
                    Reason = input.DiscrepancyReason ?? $"Goods receipt #{receipt.GoodsReceiptId}",
                    OccurredAt = now,
                    SourceType = "goods_receipt",
                    SourceId = $"{receipt.GoodsReceiptId}:{poLineId}:{batch.BatchId}"
                };
                _db.StockMovements.Add(movement);
                await _db.SaveChangesAsync(ct);

                var receiptLine = new GoodsReceiptLine
                {
                    GoodsReceiptId = receipt.GoodsReceiptId,
                    PurchaseOrderLineId = poLineId,
                    BatchId = batch.BatchId,
                    QuantityReceived = qty,
                    DiscrepancyReason = string.IsNullOrWhiteSpace(input.DiscrepancyReason) ? null : input.DiscrepancyReason.Trim(),
                    StockMovementId = movement.MovementId
                };
                _db.GoodsReceiptLines.Add(receiptLine);
                poLine.GoodsReceiptLines.Add(receiptLine);
            }

            foreach (var poLine in po.Lines)
            {
                var totalReceived = poLine.GoodsReceiptLines.Sum(l => l.QuantityReceived);
                if (totalReceived >= poLine.QuantityOrdered)
                    poLine.LineStatus = PurchaseOrderLineStatuses.Received;
                else if (totalReceived > 0m)
                    poLine.LineStatus = PurchaseOrderLineStatuses.PartiallyReceived;
            }

            po.OrderStatus = po.Lines.All(l => l.LineStatus == PurchaseOrderLineStatuses.Received)
                ? PurchaseOrderStatuses.Received
                : PurchaseOrderStatuses.PartiallyReceived;

            receipt.Status = GoodsReceiptStatuses.Confirmed;
            receipt.ReceivedAt = now;

            await _db.SaveChangesAsync(ct);
            await _audit.RecordAsync(actorUserId, "goods_receipt.confirmed", "goods_receipt", receipt.GoodsReceiptId.ToString(), ct: ct);
            await tx.CommitAsync(ct);

            var loaded = await _db.GoodsReceipts.AsNoTracking()
                .Include(r => r.Lines).ThenInclude(l => l.Batch)
                .FirstAsync(r => r.GoodsReceiptId == receiptId, ct);
            return MapReceipt(loaded);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    private static SupplierDto MapSupplier(Supplier s) => new(
        s.SupplierId.ToString(), s.SupplierName, s.ContactName, s.Phone, s.Email, s.Address, s.IsActive, Formatting.Timestamp(s.CreatedAt));

    private static PurchaseOrderDto MapOrder(PurchaseOrder po) => new(
        po.PurchaseOrderId.ToString(),
        po.SupplierId.ToString(),
        po.Supplier.SupplierName,
        po.OrderStatus,
        Formatting.Timestamp(po.OrderedAt),
        po.ExpectedDeliveryDate.HasValue ? Formatting.Date(po.ExpectedDeliveryDate.Value) : null,
        po.Reference,
        po.Notes,
        po.Lines.Select(l =>
        {
            var received = l.GoodsReceiptLines.Sum(r => r.QuantityReceived);
            var remaining = Math.Max(0m, l.QuantityOrdered - received);
            return new PurchaseOrderLineDto(
                l.PurchaseOrderLineId.ToString(),
                l.ProductId.ToString(),
                l.Product.BrandName,
                l.Product.UnitOfMeasure,
                Formatting.Quantity(l.QuantityOrdered),
                Formatting.Quantity(received),
                Formatting.Quantity(remaining),
                Formatting.Money(l.ExpectedUnitCost),
                l.LineStatus);
        }).ToList());

    private static GoodsReceiptDto MapReceipt(GoodsReceipt r) => new(
        r.GoodsReceiptId.ToString(),
        r.PurchaseOrderId.ToString(),
        r.SupplierDocumentReference,
        Formatting.Timestamp(r.ReceivedAt),
        r.Status,
        r.Lines.Select(l => new GoodsReceiptLineDto(
            l.GoodsReceiptLineId.ToString(),
            l.PurchaseOrderLineId.ToString(),
            l.BatchId.ToString(),
            l.Batch?.LotNumber ?? string.Empty,
            l.Batch?.ExpiryDate.HasValue == true ? Formatting.Date(l.Batch.ExpiryDate.Value) : null,
            Formatting.Quantity(l.QuantityReceived),
            l.DiscrepancyReason,
            l.StockMovementId.ToString())).ToList());
}

public sealed class InventoryService
{
    private readonly IPharmacyDbContext _db;
    private readonly IAuditService _audit;

    public InventoryService(IPharmacyDbContext db, IAuditService audit)
    {
        _db = db;
        _audit = audit;
    }

    public async Task<(IReadOnlyList<BatchDto> Items, PagedMeta Meta)> ListBatchesAsync(
        long? productId, string? status, string? lot, string callerRole, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        IQueryable<Batch> q = _db.Batches.AsNoTracking().Include(b => b.Product).Include(b => b.Supplier);
        if (productId.HasValue) q = q.Where(b => b.ProductId == productId.Value);
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(b => b.Status == status);
        if (!string.IsNullOrWhiteSpace(lot)) q = q.Where(b => EF.Functions.Like(b.LotNumber, $"%{lot.Trim()}%"));

        int total = await q.CountAsync(ct);
        var items = await q.OrderBy(b => b.ExpiryDate ?? DateOnly.MaxValue).ThenBy(b => b.BatchId)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        var today = CairoClock.TodayInCairo();
        return (items.Select(b => MapBatch(b, today, callerRole)).ToList(), new PagedMeta(page, pageSize, total));
    }

    public async Task<BatchDto> GetBatchAsync(long batchId, string callerRole, CancellationToken ct)
    {
        var b = await _db.Batches.AsNoTracking().Include(x => x.Product).Include(x => x.Supplier)
            .FirstOrDefaultAsync(x => x.BatchId == batchId, ct)
            ?? throw AppException.NotFound("Batch not found.");
        return MapBatch(b, CairoClock.TodayInCairo(), callerRole);
    }

    public async Task<IReadOnlyList<StockMovementDto>> GetMovementsAsync(long batchId, CancellationToken ct)
    {
        var exists = await _db.Batches.AnyAsync(b => b.BatchId == batchId, ct);
        if (!exists) throw AppException.NotFound("Batch not found.");

        var rows = await _db.StockMovements.AsNoTracking()
            .Include(m => m.User)
            .Where(m => m.BatchId == batchId)
            .OrderByDescending(m => m.OccurredAt)
            .ToListAsync(ct);

        return rows.Select(m => new StockMovementDto(
            m.MovementId.ToString(),
            m.BatchId.ToString(),
            m.User.FullName,
            m.MovementType,
            Formatting.Quantity(m.QuantityDelta),
            m.Reason,
            Formatting.Timestamp(m.OccurredAt),
            m.SourceType,
            m.SourceId)).ToList();
    }

    public async Task<StockMovementDto> RecordAdjustmentAsync(CreateStockAdjustmentRequest req, long actorUserId, CancellationToken ct)
    {
        if (!Formatting.TryParseLong(req.BatchId, out var batchId))
            throw AppException.Validation("batchId", "Valid batchId is required.");
        if (string.IsNullOrWhiteSpace(req.Reason))
            throw AppException.Validation("reason", "Reason is required for stock adjustments.");

        var movementType = string.IsNullOrWhiteSpace(req.MovementType) ? StockMovementTypes.Adjustment : req.MovementType;
        if (movementType is not (StockMovementTypes.Adjustment or StockMovementTypes.Wastage))
            throw AppException.Validation("movementType", "Must be adjustment or wastage.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var batch = await _db.Batches.FirstOrDefaultAsync(b => b.BatchId == batchId, ct)
                ?? throw AppException.NotFound("Batch not found.");

            decimal delta;
            if (!string.IsNullOrWhiteSpace(req.CountedQuantity))
            {
                if (!Formatting.TryParseDecimal(req.CountedQuantity, out var counted) || counted < 0m)
                    throw AppException.Validation("countedQuantity", "Counted quantity must be non-negative.");
                delta = counted - batch.QuantityAvailable;
            }
            else if (!string.IsNullOrWhiteSpace(req.QuantityDelta))
            {
                if (!Formatting.TryParseDecimal(req.QuantityDelta, out delta))
                    throw AppException.Validation("quantityDelta", "Invalid quantity delta.");
            }
            else
            {
                throw AppException.Validation("quantityDelta", "Provide quantityDelta or countedQuantity.");
            }

            if (delta == 0m)
                throw AppException.Validation("quantityDelta", "Quantity delta must be nonzero.");

            var nextBalance = batch.QuantityAvailable + delta;
            if (nextBalance < 0m)
                throw AppException.Conflict("Adjustment would reduce batch balance below zero.");

            batch.QuantityAvailable = nextBalance;
            if (batch.QuantityAvailable == 0m && batch.Status == BatchStatuses.Available)
                batch.Status = BatchStatuses.Depleted;

            var now = DateTime.UtcNow;
            var movement = new StockMovement
            {
                BatchId = batch.BatchId,
                UserId = actorUserId,
                MovementType = movementType,
                QuantityDelta = delta,
                Reason = req.Reason.Trim(),
                OccurredAt = now,
                SourceType = "stock_adjustment"
            };
            _db.StockMovements.Add(movement);
            await _db.SaveChangesAsync(ct);

            await _audit.RecordAsync(actorUserId, "stock.adjusted", "batch", batch.BatchId.ToString(), req.Reason.Trim(),
                new { delta, resultingBalance = batch.QuantityAvailable }, ct);

            await tx.CommitAsync(ct);

            var actor = await _db.UserAccounts.AsNoTracking().FirstAsync(u => u.UserId == actorUserId, ct);
            return new StockMovementDto(
                movement.MovementId.ToString(), movement.BatchId.ToString(), actor.FullName,
                movement.MovementType, Formatting.Quantity(movement.QuantityDelta),
                movement.Reason, Formatting.Timestamp(movement.OccurredAt), movement.SourceType, movement.SourceId);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<BatchDto> QuarantineBatchAsync(long batchId, string reason, long actorUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(reason)) throw AppException.Validation("reason", "Reason is required.");
        var batch = await _db.Batches.Include(b => b.Product).Include(b => b.Supplier)
            .FirstOrDefaultAsync(b => b.BatchId == batchId, ct)
            ?? throw AppException.NotFound("Batch not found.");

        batch.Status = BatchStatuses.Quarantined;
        batch.ReleaseRequested = false;
        batch.ReleaseRequestReason = null;
        await _db.SaveChangesAsync(ct);

        await _audit.RecordAsync(actorUserId, "batch.quarantined", "batch", batch.BatchId.ToString(), reason.Trim(), ct: ct);
        return MapBatch(batch, CairoClock.TodayInCairo(), RoleNames.Inventory);
    }

    public async Task<BatchDto> RequestReleaseAsync(long batchId, string reason, long actorUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(reason)) throw AppException.Validation("reason", "Reason is required.");
        var batch = await _db.Batches.Include(b => b.Product).Include(b => b.Supplier)
            .FirstOrDefaultAsync(b => b.BatchId == batchId, ct)
            ?? throw AppException.NotFound("Batch not found.");

        if (batch.Status != BatchStatuses.Quarantined)
            throw AppException.Conflict("Only quarantined batches can request release.");

        batch.ReleaseRequested = true;
        batch.ReleaseRequestReason = reason.Trim();
        batch.ReleaseRequestedBy = actorUserId;
        batch.ReleaseRequestedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        await _audit.RecordAsync(actorUserId, "batch.release_requested", "batch", batch.BatchId.ToString(), reason.Trim(), ct: ct);
        return MapBatch(batch, CairoClock.TodayInCairo(), RoleNames.Inventory);
    }

    public async Task<BatchDto> ApproveReleaseAsync(long batchId, string reason, long adminUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(reason)) throw AppException.Validation("reason", "Approval reason is required.");
        var batch = await _db.Batches.Include(b => b.Product).Include(b => b.Supplier)
            .FirstOrDefaultAsync(b => b.BatchId == batchId, ct)
            ?? throw AppException.NotFound("Batch not found.");

        if (batch.Status != BatchStatuses.Quarantined || !batch.ReleaseRequested)
            throw AppException.Conflict("No pending quarantine release request exists for this batch.");

        if (batch.ReleaseRequestedBy == adminUserId)
            throw AppException.Forbidden("A different Admin account must approve the quarantine release.");

        var today = CairoClock.TodayInCairo();
        if (batch.ExpiryDate.HasValue && batch.ExpiryDate.Value <= today)
            throw AppException.Conflict("Expired batches cannot be released to available status.");

        batch.Status = batch.QuantityAvailable > 0m ? BatchStatuses.Available : BatchStatuses.Depleted;
        batch.ReleaseRequested = false;
        batch.ReleaseRequestReason = null;
        await _db.SaveChangesAsync(ct);

        await _audit.RecordAsync(adminUserId, "batch.release_approved", "batch", batch.BatchId.ToString(), reason.Trim(), ct: ct);
        return MapBatch(batch, today, RoleNames.Admin);
    }

    public async Task<BatchDto> RejectReleaseAsync(long batchId, string reason, long adminUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(reason)) throw AppException.Validation("reason", "Rejection reason is required.");
        var batch = await _db.Batches.Include(b => b.Product).Include(b => b.Supplier)
            .FirstOrDefaultAsync(b => b.BatchId == batchId, ct)
            ?? throw AppException.NotFound("Batch not found.");

        if (batch.Status != BatchStatuses.Quarantined || !batch.ReleaseRequested)
            throw AppException.Conflict("No pending quarantine release request exists for this batch.");

        batch.ReleaseRequested = false;
        batch.ReleaseRequestReason = null;
        await _db.SaveChangesAsync(ct);

        await _audit.RecordAsync(adminUserId, "batch.release_rejected", "batch", batch.BatchId.ToString(), reason.Trim(), ct: ct);
        return MapBatch(batch, CairoClock.TodayInCairo(), RoleNames.Admin);
    }

    public async Task<SupplierReturnDto> CreateSupplierReturnAsync(CreateSupplierReturnRequest req, long actorUserId, CancellationToken ct)
    {
        if (!Formatting.TryParseLong(req.SupplierId, out var supplierId))
            throw AppException.Validation("supplierId", "Valid supplierId is required.");
        if (string.IsNullOrWhiteSpace(req.Reason))
            throw AppException.Validation("reason", "Reason is required.");
        if (req.Lines is null || req.Lines.Count == 0)
            throw AppException.Validation("lines", "At least one return line is required.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var now = DateTime.UtcNow;
            var sr = new SupplierReturn
            {
                SupplierId = supplierId,
                ProcessedBy = actorUserId,
                Reason = req.Reason.Trim(),
                ReturnStatus = ReturnStatuses.Completed,
                ProcessedAt = now
            };
            _db.SupplierReturns.Add(sr);
            await _db.SaveChangesAsync(ct);

            var lineSummaries = new List<object>();
            foreach (var line in req.Lines)
            {
                if (!Formatting.TryParseLong(line.BatchId, out var batchId))
                    throw AppException.Validation("lines", "Invalid batchId.");
                if (!Formatting.TryParseDecimal(line.QuantityReturned, out var qty) || qty <= 0m)
                    throw AppException.Validation("lines", "Quantity returned must be positive.");

                var batch = await _db.Batches.FirstOrDefaultAsync(b => b.BatchId == batchId, ct)
                    ?? throw AppException.NotFound($"Batch {batchId} not found.");
                if (batch.SupplierId != supplierId)
                    throw AppException.Validation("lines", "Return batch does not belong to the selected supplier.");
                if (batch.QuantityAvailable < qty)
                    throw AppException.Conflict($"Insufficient batch quantity for supplier return on lot {batch.LotNumber}.");

                batch.QuantityAvailable -= qty;
                if (batch.QuantityAvailable == 0m && batch.Status == BatchStatuses.Available)
                    batch.Status = BatchStatuses.Depleted;

                var movement = new StockMovement
                {
                    BatchId = batch.BatchId,
                    UserId = actorUserId,
                    MovementType = StockMovementTypes.SupplierReturn,
                    QuantityDelta = -qty,
                    Reason = req.Reason.Trim(),
                    OccurredAt = now,
                    SourceType = "supplier_return",
                    SourceId = $"{sr.SupplierReturnId}:{batch.BatchId}"
                };
                _db.StockMovements.Add(movement);
                await _db.SaveChangesAsync(ct);

                _db.SupplierReturnLines.Add(new SupplierReturnLine
                {
                    SupplierReturnId = sr.SupplierReturnId,
                    BatchId = batch.BatchId,
                    QuantityReturned = qty,
                    StockMovementId = movement.MovementId
                });
                lineSummaries.Add(new { batchId = batch.BatchId.ToString(), quantityReturned = Formatting.Quantity(qty) });
            }

            await _db.SaveChangesAsync(ct);
            await _audit.RecordAsync(actorUserId, "supplier_return.created", "supplier_return", sr.SupplierReturnId.ToString(), req.Reason.Trim(), ct: ct);
            await tx.CommitAsync(ct);

            return new SupplierReturnDto(sr.SupplierReturnId.ToString(), sr.SupplierId.ToString(),
                sr.Reason, sr.ReturnStatus, Formatting.Timestamp(sr.ProcessedAt), lineSummaries);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    private static BatchDto MapBatch(Batch b, DateOnly today, string role) => new(
        b.BatchId.ToString(),
        b.ProductId.ToString(),
        b.Product.BrandName,
        b.Product.UnitOfMeasure,
        b.SupplierId?.ToString(),
        b.Supplier?.SupplierName,
        b.LotNumber,
        Formatting.Date(b.ReceivedDate),
        b.ExpiryDate.HasValue ? Formatting.Date(b.ExpiryDate.Value) : null,
        Formatting.Quantity(b.QuantityReceived),
        Formatting.Quantity(b.QuantityAvailable),
        role == RoleNames.Pharmacist ? null : Formatting.Money(b.UnitCost),
        b.Status,
        b.IsEligibleForSale(today),
        b.ReleaseRequested,
        b.ReleaseRequestReason,
        Formatting.Timestamp(b.CreatedAt));
}
