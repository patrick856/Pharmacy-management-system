using Microsoft.EntityFrameworkCore;
using Pharmacy.Application.Common;
using Pharmacy.Application.DTOs;
using Pharmacy.Application.Interfaces;
using Pharmacy.Domain.Constants;
using Pharmacy.Domain.Entities;

namespace Pharmacy.Application.Services;

public sealed class SalesService
{
    private readonly IPharmacyDbContext _db;
    private readonly IAuditService _audit;

    public SalesService(IPharmacyDbContext db, IAuditService audit)
    {
        _db = db;
        _audit = audit;
    }

    public async Task<SaleDto> CheckoutAsync(CheckoutRequest req, long pharmacistUserId, CancellationToken ct)
    {
        if (req.Lines is null || req.Lines.Count == 0)
            throw AppException.Validation("lines", "At least one product line is required.");
        if (!PaymentMethods.All.Contains(req.PaymentMethod))
            throw AppException.Validation("paymentMethod", "Payment method must be cash or card.");

        long? customerId = null;
        if (!string.IsNullOrWhiteSpace(req.CustomerId))
        {
            if (!Formatting.TryParseLong(req.CustomerId, out var cid))
                throw AppException.Validation("customerId", "Invalid customerId.");
            customerId = cid;
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var now = DateTime.UtcNow;
            var today = CairoClock.TodayInCairo();
            var sale = new Sale
            {
                ProcessedBy = pharmacistUserId,
                SaleStatus = SaleStatuses.Completed,
                CreatedAt = now,
                CurrencyCode = CurrencyCodes.Egp,
                CustomerId = customerId
            };
            _db.Sales.Add(sale);
            await _db.SaveChangesAsync(ct);

            decimal subtotal = 0m;
            foreach (var input in req.Lines)
            {
                if (!Formatting.TryParseLong(input.ProductId, out var productId))
                    throw AppException.Validation("lines", "Invalid productId.");
                if (!Formatting.TryParseDecimal(input.Quantity, out var qty) || qty <= 0m)
                    throw AppException.Validation("lines", "Quantity must be greater than zero.");

                var product = await _db.Products.FirstOrDefaultAsync(p => p.ProductId == productId, ct)
                    ?? throw AppException.NotFound($"Product {productId} not found.");
                if (!product.IsActive)
                    throw AppException.Conflict($"Product {product.BrandName} is inactive and cannot be sold.");

                var eligibleBatches = await _db.Batches
                    .Where(b => b.ProductId == productId
                        && b.Status == BatchStatuses.Available
                        && b.QuantityAvailable > 0m
                        && (!b.ExpiryDate.HasValue || b.ExpiryDate.Value > today))
                    .OrderBy(b => b.ExpiryDate == null ? 1 : 0)
                    .ThenBy(b => b.ExpiryDate)
                    .ThenBy(b => b.BatchId)
                    .ToListAsync(ct);

                var totalAvailable = eligibleBatches.Sum(b => b.QuantityAvailable);
                if (totalAvailable < qty)
                    throw AppException.Conflict(
                        $"Insufficient saleable stock for {product.BrandName}. Available: {Formatting.Quantity(totalAvailable)} {product.UnitOfMeasure}.",
                        "INSUFFICIENT_STOCK");

                var lineTotal = decimal.Round(product.SalePrice * qty, 2, MidpointRounding.AwayFromZero);
                subtotal += lineTotal;

                var descParts = new[] { product.BrandName, product.Strength, product.DosageForm, product.PackSize }
                    .Where(x => !string.IsNullOrWhiteSpace(x));
                var saleLine = new SaleLine
                {
                    SaleId = sale.SaleId,
                    ProductId = product.ProductId,
                    Quantity = qty,
                    UnitPriceSnapshot = product.SalePrice,
                    LineTotal = lineTotal,
                    DescriptionSnapshot = string.Join(" ", descParts)
                };
                _db.SaleLines.Add(saleLine);
                await _db.SaveChangesAsync(ct);

                decimal remaining = qty;
                foreach (var batch in eligibleBatches)
                {
                    if (remaining <= 0m) break;
                    var take = Math.Min(batch.QuantityAvailable, remaining);
                    batch.QuantityAvailable -= take;
                    if (batch.QuantityAvailable == 0m) batch.Status = BatchStatuses.Depleted;

                    var movement = new StockMovement
                    {
                        BatchId = batch.BatchId,
                        UserId = pharmacistUserId,
                        MovementType = StockMovementTypes.Sale,
                        QuantityDelta = -take,
                        Reason = $"Sale #{sale.SaleId}",
                        OccurredAt = now,
                        SourceType = "sale_line",
                        SourceId = $"{saleLine.SaleLineId}:{batch.BatchId}"
                    };
                    _db.StockMovements.Add(movement);
                    await _db.SaveChangesAsync(ct);

                    _db.SaleBatchAllocations.Add(new SaleBatchAllocation
                    {
                        SaleLineId = saleLine.SaleLineId,
                        BatchId = batch.BatchId,
                        QuantityAllocated = take,
                        StockMovementId = movement.MovementId
                    });
                    remaining -= take;
                }
            }

            sale.Subtotal = subtotal;
            sale.GrandTotal = subtotal;

            _db.Payments.Add(new Payment
            {
                SaleId = sale.SaleId,
                PaymentMethod = req.PaymentMethod,
                Amount = sale.GrandTotal,
                PaymentStatus = PaymentStatuses.Completed,
                RecordedAt = now
            });

            await _db.SaveChangesAsync(ct);
            await _audit.RecordAsync(pharmacistUserId, "sale.checked_out", "sale", sale.SaleId.ToString(), ct: ct);
            await tx.CommitAsync(ct);

            return await GetSaleAsync(sale.SaleId, ct);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<(IReadOnlyList<SaleDto> Items, PagedMeta Meta)> ListSalesAsync(int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var q = _db.Sales.AsNoTracking()
            .Include(s => s.ProcessedByUser)
            .Include(s => s.Payment)
            .Include(s => s.Lines).ThenInclude(l => l.Allocations).ThenInclude(a => a.Batch)
            .Include(s => s.CustomerReturns).ThenInclude(r => r.Lines);

        int total = await q.CountAsync(ct);
        var list = await q.OrderByDescending(s => s.CreatedAt)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return (list.Select(MapSale).ToList(), new PagedMeta(page, pageSize, total));
    }

    public async Task<SaleDto> GetSaleAsync(long saleId, CancellationToken ct)
    {
        var sale = await _db.Sales.AsNoTracking()
            .Include(s => s.ProcessedByUser)
            .Include(s => s.Payment)
            .Include(s => s.Lines).ThenInclude(l => l.Allocations).ThenInclude(a => a.Batch)
            .Include(s => s.CustomerReturns).ThenInclude(r => r.Lines)
            .FirstOrDefaultAsync(s => s.SaleId == saleId, ct)
            ?? throw AppException.NotFound("Sale not found.");

        return MapSale(sale);
    }

    public async Task<CustomerReturnDto> CreateCustomerReturnAsync(long saleId, CreateCustomerReturnRequest req, long actorUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Reason))
            throw AppException.Validation("reason", "Return reason is required.");
        if (req.Lines is null || req.Lines.Count == 0)
            throw AppException.Validation("lines", "At least one return line is required.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var sale = await _db.Sales
                .Include(s => s.Payment)
                .Include(s => s.Lines).ThenInclude(l => l.ReturnLines)
                .Include(s => s.Lines).ThenInclude(l => l.Allocations)
                .FirstOrDefaultAsync(s => s.SaleId == saleId, ct)
                ?? throw AppException.NotFound("Sale not found.");

            if (sale.SaleStatus is SaleStatuses.Voided or SaleStatuses.Refunded)
                throw AppException.Conflict("This sale has already been fully refunded or voided.");

            var now = DateTime.UtcNow;
            var ret = new CustomerReturn
            {
                SaleId = sale.SaleId,
                ProcessedBy = actorUserId,
                Reason = req.Reason.Trim(),
                ReturnStatus = ReturnStatuses.Completed,
                ProcessedAt = now
            };
            _db.CustomerReturns.Add(ret);
            await _db.SaveChangesAsync(ct);

            foreach (var input in req.Lines)
            {
                if (!Formatting.TryParseLong(input.SaleLineId, out var saleLineId))
                    throw AppException.Validation("lines", "Invalid saleLineId.");
                if (!Formatting.TryParseDecimal(input.QuantityReturned, out var qty) || qty <= 0m)
                    throw AppException.Validation("lines", "Quantity returned must be positive.");
                if (!Formatting.TryParseDecimal(input.RefundAmount, out var refund) || refund < 0m)
                    throw AppException.Validation("lines", "Refund amount must be non-negative.");
                if (!StockDispositions.All.Contains(input.StockDisposition))
                    throw AppException.Validation("stockDisposition", "Invalid stock disposition.");

                var saleLine = sale.Lines.FirstOrDefault(l => l.SaleLineId == saleLineId)
                    ?? throw AppException.Validation("saleLineId", "Sale line does not belong to this sale.");

                var alreadyReturnedQty = saleLine.ReturnLines.Sum(rl => rl.QuantityReturned);
                var alreadyRefunded = saleLine.ReturnLines.Sum(rl => rl.RefundAmount);
                if (alreadyReturnedQty + qty > saleLine.Quantity)
                    throw AppException.Conflict("Returned quantity exceeds remaining returnable quantity.");
                if (alreadyRefunded + refund > saleLine.LineTotal)
                    throw AppException.Conflict("Refund amount exceeds remaining refundable amount.");

                long? batchId = null;
                long? movementId = null;
                Batch? batch = null;
                if (!string.IsNullOrWhiteSpace(input.BatchId))
                {
                    if (!Formatting.TryParseLong(input.BatchId, out var parsedBatchId))
                        throw AppException.Validation("batchId", "Invalid batchId.");
                    batchId = parsedBatchId;
                    batch = await _db.Batches.FirstOrDefaultAsync(b => b.BatchId == parsedBatchId, ct)
                        ?? throw AppException.Validation("batchId", "Return batch was not found.");
                    var allocated = saleLine.Allocations.Where(a => a.BatchId == parsedBatchId).Sum(a => a.QuantityAllocated);
                    if (allocated <= 0m || batch.ProductId != saleLine.ProductId)
                        throw AppException.Validation("batchId", "Return batch must be one allocated to this sale line.");
                    var previouslyReturnedFromBatch = saleLine.ReturnLines
                        .Where(rl => rl.BatchId == parsedBatchId)
                        .Sum(rl => rl.QuantityReturned);
                    if (previouslyReturnedFromBatch + qty > allocated)
                        throw AppException.Conflict("Returned quantity exceeds the quantity sold from this batch.");
                }

                if (input.StockDisposition is StockDispositions.Quarantine or StockDispositions.RestockEligible)
                {
                    if (batch is null)
                        throw AppException.Validation("batchId", "Select the original sale batch for returned stock.");
                    if (input.StockDisposition == StockDispositions.RestockEligible)
                    {
                        var today = CairoClock.TodayInCairo();
                        if (batch.Status is not (BatchStatuses.Available or BatchStatuses.Depleted)
                            || (batch.ExpiryDate.HasValue && batch.ExpiryDate.Value <= today))
                            throw AppException.Conflict("This batch is blocked or expired and cannot be returned to saleable stock.");
                    }

                    batch.QuantityAvailable += qty;
                    batch.Status = input.StockDisposition == StockDispositions.Quarantine
                        ? BatchStatuses.Quarantined
                        : BatchStatuses.Available;
                    var movement = new StockMovement
                    {
                        BatchId = batch.BatchId,
                        UserId = actorUserId,
                        MovementType = StockMovementTypes.CustomerReturn,
                        QuantityDelta = qty,
                        Reason = $"{input.StockDisposition}: {req.Reason.Trim()}",
                        OccurredAt = now,
                        SourceType = "customer_return",
                        SourceId = $"{ret.CustomerReturnId}:{saleLineId}"
                    };
                    _db.StockMovements.Add(movement);
                    await _db.SaveChangesAsync(ct);
                    movementId = movement.MovementId;
                }

                var retLine = new CustomerReturnLine
                {
                    CustomerReturnId = ret.CustomerReturnId,
                    SaleLineId = saleLineId,
                    QuantityReturned = qty,
                    RefundAmount = decimal.Round(refund, 2, MidpointRounding.AwayFromZero),
                    StockDisposition = input.StockDisposition,
                    BatchId = batchId,
                    StockMovementId = movementId
                };
                _db.CustomerReturnLines.Add(retLine);
                saleLine.ReturnLines.Add(retLine);
            }

            var fullyReturned = sale.Lines.All(l => l.ReturnLines.Sum(rl => rl.QuantityReturned) >= l.Quantity);
            sale.SaleStatus = fullyReturned ? SaleStatuses.Refunded : SaleStatuses.PartiallyRefunded;
            if (fullyReturned) sale.Payment.PaymentStatus = PaymentStatuses.Reversed;

            await _db.SaveChangesAsync(ct);
            await _audit.RecordAsync(actorUserId, "sale.refunded", "sale", sale.SaleId.ToString(), req.Reason.Trim(), ct: ct);
            await tx.CommitAsync(ct);

            return MapReturn(ret);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<SaleDto> VoidSaleAsync(long saleId, string reason, long actorUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(reason))
            throw AppException.Validation("reason", "Void reason is required.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var sale = await _db.Sales
                .Include(s => s.Payment)
                .Include(s => s.Lines).ThenInclude(l => l.Allocations).ThenInclude(a => a.Batch)
                .Include(s => s.CustomerReturns)
                .FirstOrDefaultAsync(s => s.SaleId == saleId, ct)
                ?? throw AppException.NotFound("Sale not found.");

            if (sale.SaleStatus != SaleStatuses.Completed || sale.CustomerReturns.Count > 0)
                throw AppException.Conflict("Only completed sales without prior returns can be voided.");

            var now = DateTime.UtcNow;
            sale.SaleStatus = SaleStatuses.Voided;
            sale.Payment.PaymentStatus = PaymentStatuses.Reversed;

            foreach (var line in sale.Lines)
            {
                foreach (var alloc in line.Allocations)
                {
                    alloc.Batch.QuantityAvailable += alloc.QuantityAllocated;
                    alloc.Batch.Status = BatchStatuses.Quarantined;
                    _db.StockMovements.Add(new StockMovement
                    {
                        BatchId = alloc.BatchId,
                        UserId = actorUserId,
                        MovementType = StockMovementTypes.CustomerReturn,
                        QuantityDelta = alloc.QuantityAllocated,
                        Reason = $"Void sale #{sale.SaleId}: {reason.Trim()}",
                        OccurredAt = now,
                        SourceType = "sale_void",
                        SourceId = $"{sale.SaleId}:{alloc.SaleBatchAllocationId}"
                    });
                }
            }

            await _db.SaveChangesAsync(ct);
            await _audit.RecordAsync(actorUserId, "sale.voided", "sale", sale.SaleId.ToString(), reason.Trim(), ct: ct);
            await tx.CommitAsync(ct);
            return await GetSaleAsync(saleId, ct);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    private static SaleDto MapSale(Sale s) => new(
        s.SaleId.ToString(),
        s.ProcessedByUser.FullName,
        s.SaleStatus,
        Formatting.Timestamp(s.CreatedAt),
        Formatting.Money(s.Subtotal),
        Formatting.Money(s.GrandTotal),
        s.CurrencyCode,
        s.Payment.PaymentMethod,
        s.Payment.PaymentStatus,
        s.Lines.Select(l => new SaleLineDto(
            l.SaleLineId.ToString(),
            l.ProductId.ToString(),
            l.DescriptionSnapshot,
            Formatting.Quantity(l.Quantity),
            Formatting.Money(l.UnitPriceSnapshot),
            Formatting.Money(l.LineTotal),
            l.Allocations.Select(a => new BatchAllocationSummaryDto(
                a.BatchId.ToString(),
                a.Batch.LotNumber,
                a.Batch.ExpiryDate.HasValue ? Formatting.Date(a.Batch.ExpiryDate.Value) : null,
                Formatting.Quantity(a.QuantityAllocated))).ToList())).ToList(),
        s.CustomerReturns.Select(MapReturn).ToList());

    private static CustomerReturnDto MapReturn(CustomerReturn r) => new(
        r.CustomerReturnId.ToString(),
        r.SaleId.ToString(),
        r.Reason,
        r.ReturnStatus,
        Formatting.Timestamp(r.ProcessedAt),
        r.Lines.Select(l => new CustomerReturnLineDto(
            l.CustomerReturnLineId.ToString(),
            l.SaleLineId.ToString(),
            Formatting.Quantity(l.QuantityReturned),
            Formatting.Money(l.RefundAmount),
            l.StockDisposition,
            l.BatchId?.ToString())).ToList());
}

public sealed class PrescriptionService
{
    private readonly IPharmacyDbContext _db;
    private readonly IAuditService _audit;

    public PrescriptionService(IPharmacyDbContext db, IAuditService audit)
    {
        _db = db;
        _audit = audit;
    }

    public async Task<PrescriptionAggregateQueueDto> GetAggregateQueueAsync(CancellationToken ct, bool activeOnly = false)
    {
        var queue = _db.Prescriptions.AsNoTracking();
        if (activeOnly) queue = ActiveQueue(queue);
        var grouped = await queue
            .GroupBy(p => p.PrescriptionStatus)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        var dict = grouped.ToDictionary(x => x.Status, x => x.Count);
        return new PrescriptionAggregateQueueDto(grouped.Sum(x => x.Count), dict);
    }

    public async Task<(IReadOnlyList<PrescriptionDetailDto> Items, PagedMeta Meta)> GetQueueAsync(
        string? status, string? search, int page, int pageSize, bool includeWorkflowDetails, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        IQueryable<Prescription> q = _db.Prescriptions.AsNoTracking()
            .Include(p => p.Patient)
            .Include(p => p.Prescriber)
            .Include(p => p.Lines).ThenInclude(l => l.DispenseLines);

        if (includeWorkflowDetails)
        {
            q = q.Include(p => p.Dispenses).ThenInclude(d => d.DispensedByUser)
                .Include(p => p.Dispenses).ThenInclude(d => d.Lines).ThenInclude(dl => dl.Allocations).ThenInclude(a => a.Batch);
        }

        if (status == "active")
        {
            q = ActiveQueue(q);
        }
        else if (!string.IsNullOrWhiteSpace(status))
        {
            q = q.Where(p => p.PrescriptionStatus == status);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            q = q.Where(p => p.PrescriptionId.ToString().Contains(term)
                || p.Patient.DisplayName.Contains(term)
                || p.Lines.Any(l => l.PrescribedItemText.Contains(term)));
        }

        int total = await q.CountAsync(ct);
        var list = await q.OrderByDescending(p => p.CreatedAt)
            .ThenByDescending(p => p.PrescriptionId)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        return (list.Select(p => MapDetail(p, includeWorkflowDetails)).ToList(), new PagedMeta(page, pageSize, total));
    }

    private static IQueryable<Prescription> ActiveQueue(IQueryable<Prescription> prescriptions) =>
        prescriptions.Where(p => p.PrescriptionStatus == PrescriptionStatuses.PendingReview
            || p.PrescriptionStatus == PrescriptionStatuses.Ready
            || p.PrescriptionStatus == PrescriptionStatuses.PartiallyDispensed
            || p.PrescriptionStatus == PrescriptionStatuses.AwaitingStock
            || p.PrescriptionStatus == PrescriptionStatuses.AwaitingClarification);

    public async Task<PrescriptionDetailDto> GetByIdAsync(long id, CancellationToken ct)
    {
        var p = await _db.Prescriptions.AsNoTracking()
            .Include(x => x.Patient)
            .Include(x => x.Prescriber)
            .Include(x => x.Lines).ThenInclude(l => l.DispenseLines)
            .Include(x => x.Dispenses).ThenInclude(d => d.DispensedByUser)
            .Include(x => x.Dispenses).ThenInclude(d => d.Lines).ThenInclude(dl => dl.Allocations).ThenInclude(a => a.Batch)
            .FirstOrDefaultAsync(x => x.PrescriptionId == id, ct)
            ?? throw AppException.NotFound("Prescription not found.");

        return MapDetail(p);
    }

    public async Task<PrescriptionDetailDto> CreateAsync(CreatePrescriptionRequest req, long pharmacistUserId, CancellationToken ct)
    {
        if (req.Patient is null || string.IsNullOrWhiteSpace(req.Patient.DisplayName))
            throw AppException.Validation("patient.displayName", "Patient display name is required.");
        var source = req.Source ?? PrescriptionSources.ManualEntry;
        if (!PrescriptionSources.All.Contains(source))
            throw AppException.Validation("source", "Source must be paper, manual_entry, or other.");
        if (req.Lines is null || req.Lines.Count == 0)
            throw AppException.Validation("lines", "At least one prescription line is required.");

        DateOnly? dob = null;
        if (!string.IsNullOrWhiteSpace(req.Patient.DateOfBirth))
        {
            if (!DateOnly.TryParse(req.Patient.DateOfBirth, out var parsedDob) || parsedDob > CairoClock.TodayInCairo())
                throw AppException.Validation("patient.dateOfBirth", "Date of birth cannot be in the future.");
            dob = parsedDob;
        }

        DateOnly? issueDate = null;
        if (!string.IsNullOrWhiteSpace(req.IssueDate))
        {
            if (!DateOnly.TryParse(req.IssueDate, out var parsedIssue))
                throw AppException.Validation("issueDate", "Issue date must be YYYY-MM-DD.");
            issueDate = parsedIssue;
        }

        long? prescriberId = null;
        if (!string.IsNullOrWhiteSpace(req.PrescriberId) && Formatting.TryParseLong(req.PrescriberId, out var pid))
            prescriberId = pid;

        var now = DateTime.UtcNow;
        var patient = new Patient
        {
            DisplayName = req.Patient.DisplayName.Trim(),
            DateOfBirth = dob,
            CreatedAt = now,
            IsActive = true
        };
        var rx = new Prescription
        {
            Patient = patient,
            PrescriberId = prescriberId,
            CreatedBy = pharmacistUserId,
            IssueDate = issueDate,
            Source = source,
            PrescriptionStatus = PrescriptionStatuses.PendingReview,
            CreatedAt = now
        };

        foreach (var line in req.Lines)
        {
            rx.Lines.Add(await BuildPrescriptionLineAsync(line, ct));
        }

        _db.Prescriptions.Add(rx);
        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(pharmacistUserId, "prescription.created", "prescription", rx.PrescriptionId.ToString(), ct: ct);

        return await GetByIdAsync(rx.PrescriptionId, ct);
    }

    public async Task<PrescriptionDetailDto> UpdateAsync(long rxId, UpdatePrescriptionRequest req, long pharmacistUserId, CancellationToken ct)
    {
        var rx = await _db.Prescriptions.Include(x => x.Lines).FirstOrDefaultAsync(x => x.PrescriptionId == rxId, ct)
            ?? throw AppException.NotFound("Prescription not found.");
        if (rx.PrescriptionStatus != PrescriptionStatuses.PendingReview || rx.ReviewedAt.HasValue)
            throw AppException.Conflict("Only prescriptions awaiting initial review can be corrected.");

        if (req.Source is not null)
        {
            if (!PrescriptionSources.All.Contains(req.Source)) throw AppException.Validation("source", "Invalid prescription source.");
            rx.Source = req.Source;
        }
        if (req.IssueDate is not null)
        {
            if (string.IsNullOrWhiteSpace(req.IssueDate)) rx.IssueDate = null;
            else if (DateOnly.TryParseExact(req.IssueDate, "yyyy-MM-dd", out var date)) rx.IssueDate = date;
            else throw AppException.Validation("issueDate", "Issue date must use YYYY-MM-DD.");
        }
        if (req.Lines is not null)
        {
            if (req.Lines.Count == 0) throw AppException.Validation("lines", "At least one prescription line is required.");
            var replacement = new List<PrescriptionLine>();
            foreach (var line in req.Lines)
            {
                replacement.Add(await BuildPrescriptionLineAsync(line, ct));
            }
            _db.PrescriptionLines.RemoveRange(rx.Lines);
            rx.Lines.Clear();
            foreach (var line in replacement) rx.Lines.Add(line);
        }

        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(pharmacistUserId, "prescription.updated", "prescription", rx.PrescriptionId.ToString(), ct: ct);
        return await GetByIdAsync(rxId, ct);
    }

    public async Task<PrescriptionDetailDto> ReviewAsync(long rxId, ReviewPrescriptionRequest req, long pharmacistUserId, CancellationToken ct)
    {
        if (req.Outcome is not (PrescriptionStatuses.Ready or PrescriptionStatuses.AwaitingClarification or PrescriptionStatuses.AwaitingStock))
            throw AppException.Validation("outcome", "Outcome must be ready, awaiting_clarification, or awaiting_stock.");

        var rx = await _db.Prescriptions.Include(x => x.Lines).FirstOrDefaultAsync(x => x.PrescriptionId == rxId, ct)
            ?? throw AppException.NotFound("Prescription not found.");

        if (rx.PrescriptionStatus is PrescriptionStatuses.Dispensed or PrescriptionStatuses.Cancelled)
            throw AppException.Conflict("Completed or cancelled prescriptions cannot be reviewed.");

        rx.PrescriptionStatus = req.Outcome;
        rx.ReviewedBy = pharmacistUserId;
        rx.ReviewedAt = DateTime.UtcNow;
        rx.ReviewNote = string.IsNullOrWhiteSpace(req.Note) ? null : req.Note.Trim();
        foreach (var line in rx.Lines)
        {
            if (line.LineStatus is PrescriptionStatuses.PendingReview or PrescriptionStatuses.AwaitingClarification or PrescriptionStatuses.AwaitingStock)
                line.LineStatus = req.Outcome;
        }

        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(pharmacistUserId, "prescription.reviewed", "prescription", rx.PrescriptionId.ToString(), req.Note, ct: ct);
        return await GetByIdAsync(rxId, ct);
    }

    public async Task<PrescriptionDetailDto> DispenseAsync(long rxId, CreateDispenseRequest req, long pharmacistUserId, CancellationToken ct)
    {
        if (req.Lines is null || req.Lines.Count == 0)
            throw AppException.Validation("lines", "At least one dispense line is required.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            var rx = await _db.Prescriptions
                .Include(p => p.Lines).ThenInclude(l => l.DispenseLines)
                .FirstOrDefaultAsync(p => p.PrescriptionId == rxId, ct)
                ?? throw AppException.NotFound("Prescription not found.");

            if (rx.ReviewedAt is null || rx.PrescriptionStatus is not (PrescriptionStatuses.Ready or PrescriptionStatuses.PartiallyDispensed))
                throw AppException.Conflict("Prescription must be reviewed and in ready or partially_dispensed status before dispensing.");

            var now = DateTime.UtcNow;
            var today = CairoClock.TodayInCairo();
            var dispense = new Dispense
            {
                PrescriptionId = rx.PrescriptionId,
                DispensedBy = pharmacistUserId,
                DispenseStatus = DispenseStatuses.Completed,
                DispensedAt = now,
                Notes = string.IsNullOrWhiteSpace(req.Notes) ? null : req.Notes.Trim()
            };
            _db.Dispenses.Add(dispense);
            await _db.SaveChangesAsync(ct);

            foreach (var input in req.Lines)
            {
                if (!Formatting.TryParseLong(input.PrescriptionLineId, out var rxLineId))
                    throw AppException.Validation("lines", "Invalid prescriptionLineId.");
                if (!Formatting.TryParseLong(input.ProductId, out var productId))
                    throw AppException.Validation("lines", "Invalid productId.");
                if (!Formatting.TryParseDecimal(input.QuantityDispensed, out var qty) || qty <= 0m)
                    throw AppException.Validation("lines", "Quantity dispensed must be positive.");

                var rxLine = rx.Lines.FirstOrDefault(l => l.PrescriptionLineId == rxLineId)
                    ?? throw AppException.Validation("prescriptionLineId", "Line does not belong to this prescription.");

                var previouslyDispensed = rxLine.DispenseLines.Sum(dl => dl.QuantityDispensed);
                var remainingAllowed = rxLine.QuantityPrescribed - previouslyDispensed;
                if (qty > remainingAllowed)
                    throw AppException.Conflict($"Requested quantity exceeds remaining prescribed quantity ({Formatting.Quantity(remainingAllowed)}).");

                var product = await _db.Products.FirstOrDefaultAsync(p => p.ProductId == productId && p.IsActive, ct)
                    ?? throw AppException.NotFound("Active product not found.");

                var eligibleBatches = await _db.Batches
                    .Where(b => b.ProductId == productId
                        && b.Status == BatchStatuses.Available
                        && b.QuantityAvailable > 0m
                        && (!b.ExpiryDate.HasValue || b.ExpiryDate.Value > today))
                    .OrderBy(b => b.ExpiryDate == null ? 1 : 0)
                    .ThenBy(b => b.ExpiryDate)
                    .ThenBy(b => b.BatchId)
                    .ToListAsync(ct);

                if (eligibleBatches.Sum(b => b.QuantityAvailable) < qty)
                    throw AppException.Conflict($"Insufficient eligible stock for {product.BrandName}.", "INSUFFICIENT_STOCK");

                var dispenseLine = new DispenseLine
                {
                    DispenseId = dispense.DispenseId,
                    PrescriptionLineId = rxLine.PrescriptionLineId,
                    ProductId = product.ProductId,
                    QuantityDispensed = qty,
                    DescriptionSnapshot = $"{product.BrandName} {product.Strength} {product.DosageForm}".Trim()
                };
                _db.DispenseLines.Add(dispenseLine);
                rxLine.DispenseLines.Add(dispenseLine);
                await _db.SaveChangesAsync(ct);

                decimal toAllocate = qty;
                foreach (var batch in eligibleBatches)
                {
                    if (toAllocate <= 0m) break;
                    var take = Math.Min(batch.QuantityAvailable, toAllocate);
                    batch.QuantityAvailable -= take;
                    if (batch.QuantityAvailable == 0m) batch.Status = BatchStatuses.Depleted;

                    var movement = new StockMovement
                    {
                        BatchId = batch.BatchId,
                        UserId = pharmacistUserId,
                        MovementType = StockMovementTypes.Dispense,
                        QuantityDelta = -take,
                        Reason = $"Prescription #{rx.PrescriptionId} dispense #{dispense.DispenseId}",
                        OccurredAt = now,
                        SourceType = "dispense_line",
                        SourceId = $"{dispenseLine.DispenseLineId}:{batch.BatchId}"
                    };
                    _db.StockMovements.Add(movement);
                    await _db.SaveChangesAsync(ct);

                    _db.DispenseBatchAllocations.Add(new DispenseBatchAllocation
                    {
                        DispenseLineId = dispenseLine.DispenseLineId,
                        BatchId = batch.BatchId,
                        QuantityAllocated = take,
                        StockMovementId = movement.MovementId
                    });
                    toAllocate -= take;
                }

                var newTotalDispensed = rxLine.DispenseLines.Sum(dl => dl.QuantityDispensed);
                rxLine.LineStatus = newTotalDispensed >= rxLine.QuantityPrescribed
                    ? PrescriptionStatuses.Dispensed
                    : PrescriptionStatuses.PartiallyDispensed;
            }

            rx.PrescriptionStatus = rx.Lines.All(l => l.LineStatus == PrescriptionStatuses.Dispensed)
                ? PrescriptionStatuses.Dispensed
                : PrescriptionStatuses.PartiallyDispensed;

            await _db.SaveChangesAsync(ct);
            await _audit.RecordAsync(pharmacistUserId, "prescription.dispensed", "prescription", rx.PrescriptionId.ToString(), ct: ct);
            await tx.CommitAsync(ct);

            return await GetByIdAsync(rxId, ct);
        }
        catch
        {
            await tx.RollbackAsync(ct);
            throw;
        }
    }

    public async Task<PrescriptionDetailDto> CancelAsync(long rxId, string reason, long pharmacistUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(reason))
            throw AppException.Validation("reason", "Cancellation reason is required.");

        var rx = await _db.Prescriptions.Include(x => x.Lines).FirstOrDefaultAsync(x => x.PrescriptionId == rxId, ct)
            ?? throw AppException.NotFound("Prescription not found.");

        if (rx.PrescriptionStatus == PrescriptionStatuses.Dispensed)
            throw AppException.Conflict("Fully dispensed prescriptions cannot be cancelled.");

        rx.PrescriptionStatus = PrescriptionStatuses.Cancelled;
        foreach (var l in rx.Lines) l.LineStatus = PrescriptionStatuses.Cancelled;
        await _db.SaveChangesAsync(ct);
        await _audit.RecordAsync(pharmacistUserId, "prescription.cancelled", "prescription", rx.PrescriptionId.ToString(), reason.Trim(), ct: ct);

        return await GetByIdAsync(rxId, ct);
    }

    private async Task<PrescriptionLine> BuildPrescriptionLineAsync(CreatePrescriptionLineInput input, CancellationToken ct)
    {
        if (!Formatting.TryParseDecimal(input.QuantityPrescribed, out var quantity) || quantity <= 0m)
            throw AppException.Validation("lines", "Prescribed quantity must be positive.");

        Product? product = null;
        if (!string.IsNullOrWhiteSpace(input.ProductId))
        {
            if (!Formatting.TryParseLong(input.ProductId, out var productId))
                throw AppException.Validation("lines", "Selected product was not found.");
            product = await _db.Products.AsNoTracking().FirstOrDefaultAsync(p => p.ProductId == productId, ct)
                ?? throw AppException.Validation("lines", "Selected product was not found.");
        }

        var item = input.PrescribedItemText?.Trim();
        if (string.IsNullOrEmpty(item))
        {
            if (product is null) throw AppException.Validation("lines", "Select a catalogue product.");
            item = string.IsNullOrWhiteSpace(product.Strength) ? product.BrandName : $"{product.BrandName} {product.Strength}";
        }

        var notes = input.DirectionsText?.Trim() ?? string.Empty;
        if (notes.Length > 500) throw AppException.Validation("lines", "Notes must be 500 characters or fewer.");

        return new PrescriptionLine
        {
            ProductId = product?.ProductId,
            PrescribedItemText = item,
            DirectionsText = notes,
            QuantityPrescribed = quantity,
            LineStatus = PrescriptionStatuses.PendingReview
        };
    }

    private static PrescriptionDetailDto MapDetail(Prescription p, bool includeWorkflowDetails = true)
    {
        var flags = new List<string>();
        if (p.PrescriberId is null) flags.Add("Missing prescriber reference — pharmacist review required.");
        if (p.Lines.Any(l => l.ProductId is null)) flags.Add("One or more lines are not matched to a catalogue product.");

        return new PrescriptionDetailDto(
            p.PrescriptionId.ToString(),
            p.Patient.DisplayName,
            includeWorkflowDetails && p.Patient.DateOfBirth.HasValue ? Formatting.Date(p.Patient.DateOfBirth.Value) : null,
            p.Prescriber?.DisplayName,
            p.IssueDate.HasValue ? Formatting.Date(p.IssueDate.Value) : null,
            p.Source,
            p.PrescriptionStatus,
            Formatting.Timestamp(p.CreatedAt),
            p.ReviewedAt.HasValue ? Formatting.Timestamp(p.ReviewedAt.Value) : null,
            includeWorkflowDetails ? p.ReviewNote : null,
            flags,
            p.Lines.Select(l =>
            {
                var dispensed = l.DispenseLines.Sum(d => d.QuantityDispensed);
                var remaining = Math.Max(0m, l.QuantityPrescribed - dispensed);
                return new PrescriptionLineDto(
                    l.PrescriptionLineId.ToString(),
                    l.ProductId?.ToString(),
                    l.PrescribedItemText,
                    l.DirectionsText,
                    Formatting.Quantity(l.QuantityPrescribed),
                    Formatting.Quantity(dispensed),
                    Formatting.Quantity(remaining),
                    l.LineStatus);
            }).ToList(),
            includeWorkflowDetails ? p.Dispenses.Select(d => new DispenseSummaryDto(
                d.DispenseId.ToString(),
                d.DispensedByUser.FullName,
                d.DispenseStatus,
                Formatting.Timestamp(d.DispensedAt),
                d.Notes,
                d.Lines.Select(dl => (object)new
                {
                    id = dl.DispenseLineId.ToString(),
                    prescriptionLineId = dl.PrescriptionLineId.ToString(),
                    description = dl.DescriptionSnapshot,
                    quantityDispensed = Formatting.Quantity(dl.QuantityDispensed),
                    allocations = dl.Allocations.Select(a => new
                    {
                        batchId = a.BatchId.ToString(),
                        lotNumber = a.Batch.LotNumber,
                        expiryDate = a.Batch.ExpiryDate.HasValue ? Formatting.Date(a.Batch.ExpiryDate.Value) : null,
                        quantityAllocated = Formatting.Quantity(a.QuantityAllocated)
                    })
                }).ToList())).ToList() : []);
    }
}
