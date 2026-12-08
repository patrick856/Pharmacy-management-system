using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Pharmacy.Api.Middleware;
using Pharmacy.Application.Common;
using Pharmacy.Application.DTOs;
using Pharmacy.Application.Interfaces;
using Pharmacy.Application.Services;

namespace Pharmacy.Api.Controllers;

[ApiController]
[Route("api/v1/suppliers")]
public sealed class SuppliersController : ControllerBase
{
    private readonly PurchasingService _service;
    public SuppliersController(PurchasingService service) => _service = service;

    [HttpGet]
    [Authorize(Policy = "AdminOrPharmacist")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<SupplierDto>>>> List([FromQuery] string? q, [FromQuery] bool? activeOnly, CancellationToken ct) =>
        Ok(new ApiResponse<IReadOnlyList<SupplierDto>>(await _service.ListSuppliersAsync(q, activeOnly, ct)));

    [HttpPost]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<SupplierDto>>> Create([FromBody] CreateSupplierRequest req, CancellationToken ct) =>
        StatusCode(201, new ApiResponse<SupplierDto>(await _service.CreateSupplierAsync(req, User.GetUserId(), ct)));

    [HttpPatch("{supplierId:long}")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<SupplierDto>>> Update(long supplierId, [FromBody] UpdateSupplierRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<SupplierDto>(await _service.UpdateSupplierAsync(supplierId, req, User.GetUserId(), ct)));
}

[ApiController]
[Route("api/v1/purchase-orders")]
public sealed class PurchaseOrdersController : ControllerBase
{
    private readonly PurchasingService _service;
    public PurchaseOrdersController(PurchasingService service) => _service = service;

    [HttpGet]
    [Authorize(Policy = "AdminOrPharmacist")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<PurchaseOrderDto>>>> List(
        [FromQuery] string? status, [FromQuery] long? supplierId, [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
    {
        var (items, meta) = await _service.ListPurchaseOrdersAsync(status, supplierId, page, pageSize, ct);
        return Ok(new ApiResponse<IReadOnlyList<PurchaseOrderDto>>(items, meta));
    }

    [HttpPost]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<PurchaseOrderDto>>> Create([FromBody] CreatePurchaseOrderRequest req, CancellationToken ct) =>
        StatusCode(201, new ApiResponse<PurchaseOrderDto>(await _service.CreatePurchaseOrderAsync(req, User.GetUserId(), ct)));

    [HttpGet("{orderId:long}")]
    [Authorize(Policy = "AdminOrPharmacist")]
    public async Task<ActionResult<ApiResponse<PurchaseOrderDto>>> Get(long orderId, CancellationToken ct) =>
        Ok(new ApiResponse<PurchaseOrderDto>(await _service.GetPurchaseOrderAsync(orderId, ct)));

    [HttpPatch("{orderId:long}")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<PurchaseOrderDto>>> Update(long orderId, [FromBody] UpdatePurchaseOrderRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<PurchaseOrderDto>(await _service.UpdatePurchaseOrderAsync(orderId, req, User.GetUserId(), ct)));

    [HttpPost("{orderId:long}/submit")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<PurchaseOrderDto>>> Submit(long orderId, CancellationToken ct) =>
        Ok(new ApiResponse<PurchaseOrderDto>(await _service.SubmitPurchaseOrderAsync(orderId, User.GetUserId(), ct)));

    [HttpPost("{orderId:long}/cancel")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<PurchaseOrderDto>>> Cancel(long orderId, [FromBody] CancelWithReasonRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<PurchaseOrderDto>(await _service.CancelPurchaseOrderAsync(orderId, req.Reason, User.GetUserId(), ct)));

    [HttpPost("{orderId:long}/receipts")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<GoodsReceiptDto>>> CreateReceipt(long orderId, [FromBody] CreateGoodsReceiptRequest req, CancellationToken ct) =>
        StatusCode(201, new ApiResponse<GoodsReceiptDto>(await _service.CreateDraftReceiptAsync(orderId, req, User.GetUserId(), ct)));
}

[ApiController]
[Route("api/v1/goods-receipts")]
public sealed class GoodsReceiptsController : ControllerBase
{
    private readonly PurchasingService _service;
    private readonly IIdempotencyService _idempotency;

    public GoodsReceiptsController(PurchasingService service, IIdempotencyService idempotency)
    {
        _service = service;
        _idempotency = idempotency;
    }

    [HttpPost("{receiptId:long}/confirm")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<IActionResult> Confirm(
        long receiptId,
        [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey,
        [FromBody] ConfirmGoodsReceiptRequest req,
        CancellationToken ct)
    {
        var op = $"goods-receipt:confirm:{receiptId}";
        var check = await _idempotency.BeginAsync(idempotencyKey, op, req, ct);
        if (check.Found) return Content(check.ResponseBody!, "application/json");

        GoodsReceiptDto confirmed;
        try { confirmed = await _service.ConfirmReceiptAsync(receiptId, req, User.GetUserId(), ct); }
        catch { await _idempotency.ReleaseAsync(idempotencyKey!, op, ct); throw; }
        var envelope = new ApiResponse<GoodsReceiptDto>(confirmed);
        await _idempotency.StoreAsync(idempotencyKey!, op, req, 200, envelope, ct);
        return Ok(envelope);
    }
}

[ApiController]
[Route("api/v1/batches")]
public sealed class BatchesController : ControllerBase
{
    private readonly InventoryService _service;
    public BatchesController(InventoryService service) => _service = service;

    [HttpGet]
    [Authorize(Policy = "AnyRole")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<BatchDto>>>> List(
        [FromQuery] long? productId, [FromQuery] string? status, [FromQuery] string? lot, [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default)
    {
        var (items, meta) = await _service.ListBatchesAsync(productId, status, lot, User.GetUserRole(), page, pageSize, ct);
        return Ok(new ApiResponse<IReadOnlyList<BatchDto>>(items, meta));
    }

    [HttpGet("{batchId:long}")]
    [Authorize(Policy = "AnyRole")]
    public async Task<ActionResult<ApiResponse<BatchDto>>> Get(long batchId, CancellationToken ct) =>
        Ok(new ApiResponse<BatchDto>(await _service.GetBatchAsync(batchId, User.GetUserRole(), ct)));

    [HttpGet("{batchId:long}/movements")]
    [Authorize(Policy = "AnyRole")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<StockMovementDto>>>> Movements(long batchId, CancellationToken ct) =>
        Ok(new ApiResponse<IReadOnlyList<StockMovementDto>>(await _service.GetMovementsAsync(batchId, ct)));

    [HttpPost("{batchId:long}/quarantine")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<BatchDto>>> Quarantine(long batchId, [FromBody] BatchActionReasonRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<BatchDto>(await _service.QuarantineBatchAsync(batchId, req.Reason, User.GetUserId(), ct)));

    [HttpPost("{batchId:long}/release-request")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<BatchDto>>> ReleaseRequest(long batchId, [FromBody] BatchActionReasonRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<BatchDto>(await _service.RequestReleaseAsync(batchId, req.Reason, User.GetUserId(), ct)));

    [HttpPost("{batchId:long}/approve-release")]
    [Authorize(Policy = "AdminOnly")]
    public async Task<ActionResult<ApiResponse<BatchDto>>> ApproveRelease(long batchId, [FromBody] BatchActionReasonRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<BatchDto>(await _service.ApproveReleaseAsync(batchId, req.Reason, User.GetUserId(), ct)));

    [HttpPost("{batchId:long}/reject-release")]
    [Authorize(Policy = "AdminOnly")]
    public async Task<ActionResult<ApiResponse<BatchDto>>> RejectRelease(long batchId, [FromBody] BatchActionReasonRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<BatchDto>(await _service.RejectReleaseAsync(batchId, req.Reason, User.GetUserId(), ct)));
}

[ApiController]
[Route("api/v1/stock-adjustments")]
public sealed class StockAdjustmentsController : ControllerBase
{
    private readonly InventoryService _service;
    public StockAdjustmentsController(InventoryService service) => _service = service;

    [HttpPost]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<StockMovementDto>>> Create([FromBody] CreateStockAdjustmentRequest req, CancellationToken ct) =>
        StatusCode(201, new ApiResponse<StockMovementDto>(await _service.RecordAdjustmentAsync(req, User.GetUserId(), ct)));
}

[ApiController]
[Route("api/v1/supplier-returns")]
public sealed class SupplierReturnsController : ControllerBase
{
    private readonly InventoryService _service;
    public SupplierReturnsController(InventoryService service) => _service = service;

    [HttpPost]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<SupplierReturnDto>>> Create([FromBody] CreateSupplierReturnRequest req, CancellationToken ct) =>
        StatusCode(201, new ApiResponse<SupplierReturnDto>(await _service.CreateSupplierReturnAsync(req, User.GetUserId(), ct)));
}
