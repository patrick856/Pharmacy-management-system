using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Pharmacy.Api.Middleware;
using Pharmacy.Application.Common;
using Pharmacy.Application.DTOs;
using Pharmacy.Application.Interfaces;
using Pharmacy.Application.Services;
using Pharmacy.Domain.Constants;

namespace Pharmacy.Api.Controllers;

[ApiController]
[Route("api/v1/sales")]
public sealed class SalesController : ControllerBase
{
    private readonly SalesService _service;
    private readonly IIdempotencyService _idempotency;

    public SalesController(SalesService service, IIdempotencyService idempotency)
    {
        _service = service;
        _idempotency = idempotency;
    }

    [HttpPost("checkout")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<IActionResult> Checkout(
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey,
        [FromBody] CheckoutRequest req,
        CancellationToken ct)
    {
        const string op = "sales:checkout";
        var check = await _idempotency.BeginAsync(idempotencyKey, op, req, ct);
        if (check.Found) return new ContentResult { StatusCode = check.StatusCode, Content = check.ResponseBody, ContentType = "application/json" };

        SaleDto sale;
        try { sale = await _service.CheckoutAsync(req, User.GetUserId(), ct); }
        catch { await _idempotency.ReleaseAsync(idempotencyKey!, op, ct); throw; }
        var envelope = new ApiResponse<SaleDto>(sale);
        await _idempotency.StoreAsync(idempotencyKey!, op, req, 201, envelope, ct);
        return StatusCode(201, envelope);
    }

    [HttpGet]
    [Authorize(Policy = "AdminOrPharmacist")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<SaleDto>>>> List([FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
    {
        var (items, meta) = await _service.ListSalesAsync(page, pageSize, ct);
        return Ok(new ApiResponse<IReadOnlyList<SaleDto>>(items, meta));
    }

    [HttpGet("{saleId:long}")]
    [Authorize(Policy = "AdminOrPharmacist")]
    public async Task<ActionResult<ApiResponse<SaleDto>>> Get(long saleId, CancellationToken ct) =>
        Ok(new ApiResponse<SaleDto>(await _service.GetSaleAsync(saleId, ct)));

    [HttpPost("{saleId:long}/returns")]
    [Authorize(Policy = "AdminOrPharmacist")]
    public async Task<ActionResult<ApiResponse<CustomerReturnDto>>> Return(long saleId, [FromBody] CreateCustomerReturnRequest req, CancellationToken ct) =>
        StatusCode(201, new ApiResponse<CustomerReturnDto>(await _service.CreateCustomerReturnAsync(saleId, req, User.GetUserId(), ct)));

    [HttpPost("{saleId:long}/void")]
    [Authorize(Policy = "AdminOrPharmacist")]
    public async Task<ActionResult<ApiResponse<SaleDto>>> Void(long saleId, [FromBody] CancelWithReasonRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<SaleDto>(await _service.VoidSaleAsync(saleId, req.Reason, User.GetUserId(), ct)));
}

[ApiController]
[Route("api/v1/prescriptions")]
public sealed class PrescriptionsController : ControllerBase
{
    private readonly PrescriptionService _service;
    private readonly IIdempotencyService _idempotency;

    public PrescriptionsController(PrescriptionService service, IIdempotencyService idempotency)
    {
        _service = service;
        _idempotency = idempotency;
    }

    [HttpGet("queue")]
    [Authorize(Policy = "AdminOrPharmacist")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<PrescriptionDetailDto>>>> Queue(
        [FromQuery] string? status, [FromQuery] string? q, [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
    {
        var (items, meta) = await _service.GetQueueAsync(status, q, page, pageSize, User.IsInRole(RoleNames.Pharmacist), ct);
        return Ok(new ApiResponse<IReadOnlyList<PrescriptionDetailDto>>(items, meta));
    }

    [HttpPost]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<PrescriptionDetailDto>>> Create([FromBody] CreatePrescriptionRequest req, CancellationToken ct) =>
        StatusCode(201, new ApiResponse<PrescriptionDetailDto>(await _service.CreateAsync(req, User.GetUserId(), ct)));

    [HttpPatch("{prescriptionId:long}")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<PrescriptionDetailDto>>> Update(long prescriptionId, [FromBody] UpdatePrescriptionRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<PrescriptionDetailDto>(await _service.UpdateAsync(prescriptionId, req, User.GetUserId(), ct)));

    [HttpGet("{prescriptionId:long}")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<PrescriptionDetailDto>>> Get(long prescriptionId, CancellationToken ct) =>
        Ok(new ApiResponse<PrescriptionDetailDto>(await _service.GetByIdAsync(prescriptionId, ct)));

    [HttpPost("{prescriptionId:long}/review")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<PrescriptionDetailDto>>> Review(long prescriptionId, [FromBody] ReviewPrescriptionRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<PrescriptionDetailDto>(await _service.ReviewAsync(prescriptionId, req, User.GetUserId(), ct)));

    [HttpPost("{prescriptionId:long}/dispenses")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<IActionResult> Dispense(
        long prescriptionId,
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey,
        [FromBody] CreateDispenseRequest req,
        CancellationToken ct)
    {
        var op = $"prescription:dispense:{prescriptionId}";
        var check = await _idempotency.BeginAsync(idempotencyKey, op, req, ct);
        if (check.Found) return new ContentResult { StatusCode = check.StatusCode, Content = check.ResponseBody, ContentType = "application/json" };

        PrescriptionDetailDto updated;
        try { updated = await _service.DispenseAsync(prescriptionId, req, User.GetUserId(), ct); }
        catch { await _idempotency.ReleaseAsync(idempotencyKey!, op, ct); throw; }
        var envelope = new ApiResponse<PrescriptionDetailDto>(updated);
        await _idempotency.StoreAsync(idempotencyKey!, op, req, 201, envelope, ct);
        return StatusCode(201, envelope);
    }

    [HttpPost("{prescriptionId:long}/cancel")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<PrescriptionDetailDto>>> Cancel(long prescriptionId, [FromBody] CancelWithReasonRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<PrescriptionDetailDto>(await _service.CancelAsync(prescriptionId, req.Reason, User.GetUserId(), ct)));
}

[ApiController]
[Route("api/v1/dashboard")]
public sealed class DashboardController(ReportService reports, PrescriptionService prescriptions, IConfiguration config) : ControllerBase
{
    [HttpGet("admin")]
    [Authorize(Policy = "AdminOnly")]
    public async Task<ActionResult<ApiResponse<object>>> Admin(CancellationToken ct) =>
        Ok(new ApiResponse<object>(await reports.GetAdminDashboardAsync(ct)));

    [HttpGet("pharmacist")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<object>>> Pharmacist(CancellationToken ct)
    {
        var lowThreshold = config.GetValue<decimal>("Pharmacy:LowStockThreshold", 10m);
        var nearDays = config.GetValue<int>("Pharmacy:NearExpiryDays", 60);
        var inventory = await reports.GetInventoryReportAsync(lowThreshold, nearDays, ct, countsOnly: true);
        var prescriptionsInQueue = await prescriptions.GetAggregateQueueAsync(ct, activeOnly: true);
        return Ok(new ApiResponse<object>(new { inventory, prescriptionsInQueue }));
    }
}

[ApiController]
[Route("api/v1/reports")]
[Authorize(Policy = "AdminOnly")]
public sealed class ReportsController : ControllerBase
{
    private readonly ReportService _reports;
    private readonly PrescriptionService _prescriptions;
    private readonly IConfiguration _config;

    public ReportsController(ReportService reports, PrescriptionService prescriptions, IConfiguration config)
    {
        _reports = reports;
        _prescriptions = prescriptions;
        _config = config;
    }

    [HttpGet("inventory")]
    public async Task<ActionResult<ApiResponse<object>>> Inventory(CancellationToken ct)
    {
        var lowThreshold = _config.GetValue<decimal>("Pharmacy:LowStockThreshold", 10m);
        var nearDays = _config.GetValue<int>("Pharmacy:NearExpiryDays", 60);
        return Ok(new ApiResponse<object>(await _reports.GetInventoryReportAsync(lowThreshold, nearDays, ct)));
    }

    [HttpGet("purchasing")]
    public async Task<ActionResult<ApiResponse<object>>> Purchasing([FromQuery] bool details, [FromQuery] long? supplierId, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, CancellationToken ct) =>
        Ok(new ApiResponse<object>(await _reports.GetPurchasingReportAsync(from, to, ct, details, supplierId)));

    [HttpGet("sales")]
    public async Task<ActionResult<ApiResponse<object>>> Sales([FromQuery] bool details, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, CancellationToken ct) =>
        Ok(new ApiResponse<object>(await _reports.GetSalesReportAsync(from, to, ct, details)));

    [HttpGet("prescription-work-queue")]
    public async Task<ActionResult<ApiResponse<PrescriptionAggregateQueueDto>>> PrescriptionWorkQueue(CancellationToken ct) =>
        Ok(new ApiResponse<PrescriptionAggregateQueueDto>(await _prescriptions.GetAggregateQueueAsync(ct)));
}

[ApiController]
[Route("api/v1/audit-logs")]
[Authorize(Policy = "AdminOnly")]
public sealed class AuditLogsController : ControllerBase
{
    private readonly IPharmacyDbContext _db;
    public AuditLogsController(IPharmacyDbContext db) => _db = db;

    [HttpGet]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<AuditLogDto>>>> List(
        [FromQuery] string? action,
        [FromQuery] string? targetType,
        [FromQuery] long? actorUserId,
        [FromQuery] DateOnly? from,
        [FromQuery] DateOnly? to,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);
        if (from.HasValue && to.HasValue && from.Value > to.Value)
            throw AppException.Validation("from", "Start date cannot be after end date.");

        var q = _db.AuditLogs.AsNoTracking().Include(a => a.ActorUser).AsQueryable();
        if (!string.IsNullOrWhiteSpace(action)) q = q.Where(a => a.Action == action.Trim());
        if (!string.IsNullOrWhiteSpace(targetType)) q = q.Where(a => a.TargetType == targetType.Trim());
        if (actorUserId.HasValue) q = q.Where(a => a.ActorUserId == actorUserId.Value);
        if (from.HasValue) q = q.Where(a => a.OccurredAt >= from.Value.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc));
        if (to.HasValue) q = q.Where(a => a.OccurredAt <= to.Value.ToDateTime(TimeOnly.MaxValue, DateTimeKind.Utc));

        int total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(a => a.OccurredAt)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(a => new AuditLogDto(
                a.AuditId.ToString(),
                a.ActorUserId.ToString(),
                a.ActorUser.FullName,
                a.Action,
                a.TargetType,
                a.TargetId,
                a.Reason,
                Formatting.Timestamp(a.OccurredAt),
                a.Details))
            .ToListAsync(ct);

        return Ok(new ApiResponse<IReadOnlyList<AuditLogDto>>(items, new PagedMeta(page, pageSize, total)));
    }
}
