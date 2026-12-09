using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Pharmacy.Api.Middleware;
using Pharmacy.Application.Common;
using Pharmacy.Application.DTOs;
using Pharmacy.Application.Interfaces;
using Pharmacy.Application.Services;
using Pharmacy.Domain.Search;

namespace Pharmacy.Api.Controllers;

[ApiController]
[Route("api/v1/products")]
public sealed class ProductsController : ControllerBase
{
    private readonly ProductService _service;
    private readonly IAvlProductIndex _avl;

    public ProductsController(ProductService service, IAvlProductIndex avl)
    {
        _service = service;
        _avl = avl;
    }

    [HttpGet("search")]
    [Authorize(Policy = "AnyRole")]
    public async Task<ActionResult<ApiResponse<ProductSearchResponseDto>>> Search(
        [FromQuery] string q,
        [FromQuery] string mode = "exact",
        [FromQuery] string? category = null,
        [FromQuery] bool activeOnly = true,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        var (result, meta) = await _service.SearchAsync(q, mode, category, activeOnly, page, pageSize, ct);
        return Ok(new ApiResponse<ProductSearchResponseDto>(result, meta));
    }

    [HttpGet("avl-demo")]
    [Authorize(Policy = "AnyRole")]
    public ActionResult<ApiResponse<object>> AvlBenchmarkDemo([FromQuery] int datasetSize = 1000)
    {
        datasetSize = Math.Clamp(datasetSize, 10, 10000);
        var liveStats = _avl.GetStats();
        var runs = AvlBenchmark.RunDemonstration(datasetSize);
        return Ok(new ApiResponse<object>(new
        {
            liveIndex = new { liveStats.KeyCount, liveStats.TreeHeight, liveStats.IsBalanced },
            benchmarkRuns = runs
        }));
    }

    [HttpGet]
    [Authorize(Policy = "AnyRole")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ProductSummaryDto>>>> List(
        [FromQuery] string? category = null,
        [FromQuery] bool? activeOnly = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken ct = default)
    {
        var (items, meta) = await _service.ListAsync(category, activeOnly, page, pageSize, ct);
        return Ok(new ApiResponse<IReadOnlyList<ProductSummaryDto>>(items, meta));
    }

    [HttpGet("{productId:long}")]
    [Authorize(Policy = "AnyRole")]
    public async Task<ActionResult<ApiResponse<ProductSummaryDto>>> GetById(long productId, CancellationToken ct) =>
        Ok(new ApiResponse<ProductSummaryDto>(await _service.GetByIdAsync(productId, ct)));

    [HttpPost]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<ProductSummaryDto>>> Create([FromBody] CreateProductRequest req, CancellationToken ct)
    {
        var created = await _service.CreateAsync(req, User.GetUserId(), ct);
        return StatusCode(201, new ApiResponse<ProductSummaryDto>(created));
    }

    [HttpPatch("{productId:long}")]
    [Authorize(Policy = "AdminOrPharmacist")]
    public async Task<ActionResult<ApiResponse<ProductSummaryDto>>> Update(long productId, [FromBody] UpdateProductRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<ProductSummaryDto>(await _service.UpdateAsync(productId, req, User.GetUserId(), ct)));

    [HttpPost("{productId:long}/deactivate")]
    [Authorize(Policy = "PharmacistOnly")]
    public async Task<ActionResult<ApiResponse<ProductSummaryDto>>> Deactivate(long productId, CancellationToken ct) =>
        Ok(new ApiResponse<ProductSummaryDto>(await _service.DeactivateAsync(productId, User.GetUserId(), ct)));

    [HttpPost("{productId:long}/quarantine-stock")]
    [Authorize(Policy = "AdminOnly")]
    public async Task<ActionResult<ApiResponse<ProductSummaryDto>>> QuarantineStock(
        long productId, [FromBody] BatchActionReasonRequest req, CancellationToken ct) =>
        Ok(new ApiResponse<ProductSummaryDto>(await _service.QuarantineStockAsync(productId, req.Reason, User.GetUserId(), ct)));
}
