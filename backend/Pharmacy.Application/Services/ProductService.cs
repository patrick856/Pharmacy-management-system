using Microsoft.EntityFrameworkCore;
using Pharmacy.Application.Common;
using Pharmacy.Application.DTOs;
using Pharmacy.Application.Interfaces;
using Pharmacy.Domain.Constants;
using Pharmacy.Domain.Entities;
using Pharmacy.Domain.Search;

namespace Pharmacy.Application.Services;

public sealed class ProductService
{
    private readonly IPharmacyDbContext _db;
    private readonly IAvlProductIndex _avl;
    private readonly IAuditService _audit;

    public ProductService(IPharmacyDbContext db, IAvlProductIndex avl, IAuditService audit)
    {
        _db = db;
        _avl = avl;
        _audit = audit;
    }

    public async Task<(ProductSearchResponseDto Result, PagedMeta Meta)> SearchAsync(
        string query,
        string mode,
        string? category,
        bool activeOnly,
        int page,
        int pageSize,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(query))
            throw AppException.Validation("q", "Search query is required.");

        mode = mode.Trim().ToLowerInvariant();
        if (mode is not ("exact" or "barcode" or "partial"))
            throw AppException.Validation("mode", "Mode must be exact, barcode, or partial.");

        if (!string.IsNullOrWhiteSpace(category) && !ProductCategories.All.Contains(category))
            throw AppException.Validation("category", "Invalid product category.");

        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        IQueryable<Product> baseQuery = _db.Products.AsNoTracking().Include(p => p.Aliases).Include(p => p.Batches);
        if (activeOnly) baseQuery = baseQuery.Where(p => p.IsActive);
        if (!string.IsNullOrWhiteSpace(category)) baseQuery = baseQuery.Where(p => p.Category == category);

        int? avlComparisons = null;
        int? avlHeight = null;
        int? avlKeys = null;
        string matchType = mode == "partial" ? "partial" : "exact";
        List<Product> matched;

        if (mode == "exact")
        {
            var lookup = _avl.SearchPrefixOrSuccessor(query);
            avlComparisons = lookup.Comparisons;
            avlHeight = lookup.TreeHeight;
            avlKeys = lookup.KeyCount;
            if (lookup.IsSuccessor) matchType = "successor";
            if (lookup.IsPrefix) matchType = "prefix";

            if (lookup.ProductIds.Count == 0)
            {
                return (new ProductSearchResponseDto(Array.Empty<ProductSummaryDto>(), mode, avlComparisons, avlHeight, avlKeys, lookup.PrefixChecks),
                    new PagedMeta(page, pageSize, 0));
            }

            var ids = lookup.ProductIds.ToArray();
            var indexedProducts = baseQuery.Where(p => EF.Parameter(ids).Contains(p.ProductId));
            int indexedTotal = await indexedProducts.CountAsync(ct);
            var indexedPage = await indexedProducts
                .OrderBy(p => p.BrandName).ThenBy(p => p.Strength).ThenBy(p => p.ProductId)
                .Skip((page - 1) * pageSize).Take(pageSize)
                .ToListAsync(ct);
            var indexedToday = CairoClock.TodayInCairo();
            var indexedItems = indexedPage.Select(p => MapSummary(p, indexedToday, matchType)).ToList();
            return (new ProductSearchResponseDto(indexedItems, mode, avlComparisons, avlHeight, avlKeys, lookup.PrefixChecks),
                new PagedMeta(page, pageSize, indexedTotal));
        }
        else if (mode == "barcode")
        {
            var trimmed = query.Trim();
            matched = await baseQuery
                .Where(p => p.Barcode == trimmed)
                .ToListAsync(ct);
        }
        else
        {
            var norm = KeyNormalizer.Normalize(query);
            var trimmed = query.Trim();
            matched = await baseQuery
                .Where(p =>
                    EF.Functions.Like(p.BrandName, $"%{trimmed}%") ||
                    (p.GenericName != null && EF.Functions.Like(p.GenericName, $"%{trimmed}%")) ||
                    EF.Functions.Like(p.ProductCode, $"%{trimmed}%") ||
                    p.Aliases.Any(a => EF.Functions.Like(a.NormalizedAlias, $"%{norm}%")))
                .OrderByDescending(p => p.BrandName == trimmed)
                .ThenByDescending(p => p.BrandName.StartsWith(trimmed))
                .ThenByDescending(p => p.GenericName != null && p.GenericName.StartsWith(trimmed))
                .ThenBy(p => p.BrandName).ThenBy(p => p.Strength)
                .ToListAsync(ct);
        }

        int total = matched.Count;
        var today = CairoClock.TodayInCairo();
        var paged = matched
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(p => MapSummary(p, today, matchType))
            .ToList();

        return (new ProductSearchResponseDto(paged, mode, avlComparisons, avlHeight, avlKeys),
            new PagedMeta(page, pageSize, total));
    }

    public async Task<(IReadOnlyList<ProductSummaryDto> Items, PagedMeta Meta)> ListAsync(
        string? category, bool? activeOnly, int page, int pageSize, CancellationToken ct)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        IQueryable<Product> q = _db.Products.AsNoTracking().Include(p => p.Aliases).Include(p => p.Batches);
        if (!string.IsNullOrWhiteSpace(category)) q = q.Where(p => p.Category == category);
        if (activeOnly == true) q = q.Where(p => p.IsActive);

        int total = await q.CountAsync(ct);
        var items = await q.OrderBy(p => p.BrandName).ThenBy(p => p.Strength)
            .ThenBy(p => p.ProductId)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);

        var today = CairoClock.TodayInCairo();
        return (items.Select(p => MapSummary(p, today)).ToList(), new PagedMeta(page, pageSize, total));
    }

    public async Task<ProductSummaryDto> GetByIdAsync(long productId, CancellationToken ct)
    {
        var p = await _db.Products.AsNoTracking().Include(x => x.Aliases).Include(x => x.Batches)
            .FirstOrDefaultAsync(x => x.ProductId == productId, ct)
            ?? throw AppException.NotFound("Product not found.");

        return MapSummary(p, CairoClock.TodayInCairo());
    }

    public async Task<ProductSummaryDto> CreateAsync(CreateProductRequest req, long actorUserId, CancellationToken ct)
    {
        var errors = new Dictionary<string, string>();
        if (string.IsNullOrWhiteSpace(req.ProductCode)) errors["productCode"] = "Product code is required.";
        if (string.IsNullOrWhiteSpace(req.BrandName)) errors["brandName"] = "Brand name is required.";
        if (!ProductCategories.All.Contains(req.Category)) errors["category"] = "Must be medicine, medical_supply, or personal_care.";
        if (!PrescriptionClasses.All.Contains(req.PrescriptionClass)) errors["prescriptionClass"] = "Must be prescription_only, OTC, or not_applicable.";
        if (!UnitsOfMeasure.All.Contains(req.UnitOfMeasure)) errors["unitOfMeasure"] = "Must be pack, piece, mL, or g.";
        if (!Formatting.TryParseDecimal(req.SalePrice, out var price) || price < 0m) errors["salePrice"] = "Sale price must be a non-negative decimal.";
        if (errors.Count > 0) throw AppException.Validation("Check the highlighted fields.", errors);

        var code = req.ProductCode.Trim();
        if (await _db.Products.AnyAsync(p => p.ProductCode == code, ct))
            throw AppException.Conflict("A product with this code already exists.", "DUPLICATE_PRODUCT_CODE",
                new Dictionary<string, string> { ["productCode"] = "Product code must be unique." });

        var barcode = string.IsNullOrWhiteSpace(req.Barcode) ? null : req.Barcode.Trim();
        if (barcode is not null && await _db.Products.AnyAsync(p => p.Barcode == barcode, ct))
            throw AppException.Conflict("A product with this barcode already exists.", "DUPLICATE_BARCODE",
                new Dictionary<string, string> { ["barcode"] = "Barcode must be unique." });

        var now = DateTime.UtcNow;
        var product = new Product
        {
            ProductCode = code,
            Barcode = barcode,
            BrandName = req.BrandName.Trim(),
            GenericName = string.IsNullOrWhiteSpace(req.GenericName) ? null : req.GenericName.Trim(),
            Strength = string.IsNullOrWhiteSpace(req.Strength) ? null : req.Strength.Trim(),
            DosageForm = string.IsNullOrWhiteSpace(req.DosageForm) ? null : req.DosageForm.Trim(),
            PackSize = string.IsNullOrWhiteSpace(req.PackSize) ? null : req.PackSize.Trim(),
            UnitOfMeasure = req.UnitOfMeasure,
            Manufacturer = string.IsNullOrWhiteSpace(req.Manufacturer) ? null : req.Manufacturer.Trim(),
            Category = req.Category,
            PrescriptionClass = req.PrescriptionClass,
            SalePrice = decimal.Round(price, 2, MidpointRounding.AwayFromZero),
            CurrencyCode = CurrencyCodes.Egp,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };

        if (req.Aliases is not null)
        {
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var raw in req.Aliases)
            {
                var norm = KeyNormalizer.Normalize(raw);
                if (!string.IsNullOrEmpty(norm) && seen.Add(norm))
                {
                    product.Aliases.Add(new ProductAlias { AliasText = raw.Trim(), NormalizedAlias = norm });
                }
            }
        }

        _db.Products.Add(product);
        await _db.SaveChangesAsync(ct);

        await _audit.RecordAsync(actorUserId, "product.created", "product", product.ProductId.ToString(),
            details: new { product.ProductCode, product.BrandName }, ct: ct);

        await SyncAvlAfterCommitAsync(product, ct);
        return MapSummary(product, CairoClock.TodayInCairo());
    }

    public async Task<ProductSummaryDto> UpdateAsync(long productId, UpdateProductRequest req, long actorUserId, CancellationToken ct)
    {
        var product = await _db.Products.Include(p => p.Aliases).Include(p => p.Batches)
            .FirstOrDefaultAsync(p => p.ProductId == productId, ct)
            ?? throw AppException.NotFound("Product not found.");

        if (req.Barcode is not null)
        {
            var barcode = string.IsNullOrWhiteSpace(req.Barcode) ? null : req.Barcode.Trim();
            if (barcode is not null && await _db.Products.AnyAsync(p => p.Barcode == barcode && p.ProductId != productId, ct))
                throw AppException.Conflict("Barcode already assigned to another product.", "DUPLICATE_BARCODE",
                    new Dictionary<string, string> { ["barcode"] = "Barcode must be unique." });
            product.Barcode = barcode;
        }

        if (!string.IsNullOrWhiteSpace(req.BrandName)) product.BrandName = req.BrandName.Trim();
        if (req.GenericName is not null) product.GenericName = string.IsNullOrWhiteSpace(req.GenericName) ? null : req.GenericName.Trim();
        if (req.Strength is not null) product.Strength = string.IsNullOrWhiteSpace(req.Strength) ? null : req.Strength.Trim();
        if (req.DosageForm is not null) product.DosageForm = string.IsNullOrWhiteSpace(req.DosageForm) ? null : req.DosageForm.Trim();
        if (req.PackSize is not null) product.PackSize = string.IsNullOrWhiteSpace(req.PackSize) ? null : req.PackSize.Trim();
        if (req.Manufacturer is not null) product.Manufacturer = string.IsNullOrWhiteSpace(req.Manufacturer) ? null : req.Manufacturer.Trim();

        if (req.UnitOfMeasure is not null)
        {
            if (!UnitsOfMeasure.All.Contains(req.UnitOfMeasure)) throw AppException.Validation("unitOfMeasure", "Invalid unit.");
            product.UnitOfMeasure = req.UnitOfMeasure;
        }
        if (req.Category is not null)
        {
            if (!ProductCategories.All.Contains(req.Category)) throw AppException.Validation("category", "Invalid category.");
            product.Category = req.Category;
        }
        if (req.PrescriptionClass is not null)
        {
            if (!PrescriptionClasses.All.Contains(req.PrescriptionClass)) throw AppException.Validation("prescriptionClass", "Invalid prescription class.");
            product.PrescriptionClass = req.PrescriptionClass;
        }
        if (req.SalePrice is not null)
        {
            if (!Formatting.TryParseDecimal(req.SalePrice, out var price) || price < 0m)
                throw AppException.Validation("salePrice", "Sale price must be non-negative.");
            product.SalePrice = decimal.Round(price, 2, MidpointRounding.AwayFromZero);
        }

        if (req.Aliases is not null)
        {
            _db.ProductAliases.RemoveRange(product.Aliases);
            product.Aliases.Clear();
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var raw in req.Aliases)
            {
                var norm = KeyNormalizer.Normalize(raw);
                if (!string.IsNullOrEmpty(norm) && seen.Add(norm))
                {
                    product.Aliases.Add(new ProductAlias { ProductId = product.ProductId, AliasText = raw.Trim(), NormalizedAlias = norm });
                }
            }
        }

        product.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        await _audit.RecordAsync(actorUserId, "product.updated", "product", product.ProductId.ToString(), ct: ct);
        await _avl.RebuildFromDatabaseAsync(_db, ct);

        return MapSummary(product, CairoClock.TodayInCairo());
    }

    public async Task<ProductSummaryDto> DeactivateAsync(long productId, long actorUserId, CancellationToken ct)
    {
        var product = await _db.Products.Include(p => p.Aliases).Include(p => p.Batches)
            .FirstOrDefaultAsync(p => p.ProductId == productId, ct)
            ?? throw AppException.NotFound("Product not found.");

        product.IsActive = false;
        product.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        await _audit.RecordAsync(actorUserId, "product.deactivated", "product", product.ProductId.ToString(), ct: ct);
        await _avl.RebuildFromDatabaseAsync(_db, ct);

        return MapSummary(product, CairoClock.TodayInCairo());
    }

    public async Task<ProductSummaryDto> QuarantineStockAsync(long productId, string reason, long actorUserId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(reason) || reason.Trim().Length > 500)
            throw AppException.Validation("reason", "Enter a quarantine reason of up to 500 characters.");

        await using var tx = await _db.Database.BeginTransactionAsync(ct);
        var product = await _db.Products.Include(p => p.Aliases).Include(p => p.Batches)
            .FirstOrDefaultAsync(p => p.ProductId == productId, ct)
            ?? throw AppException.NotFound("Product not found.");
        if (product.Category != ProductCategories.Medicine)
            throw AppException.Validation("productId", "Select a medicine to quarantine its stock.");

        var today = CairoClock.TodayInCairo();
        var batches = product.Batches.Where(b => b.IsEligibleForSale(today)).ToList();
        if (batches.Count > 0)
        {
            foreach (var batch in batches) batch.Quarantine();
            await _db.SaveChangesAsync(ct);
            await _audit.RecordAsync(actorUserId, "product.stock_quarantined", "product", productId.ToString(), reason.Trim(),
                new { batchIds = batches.Select(b => b.BatchId.ToString()).ToArray() }, ct);
        }

        await tx.CommitAsync(ct);
        return MapSummary(product, today);
    }

    private async Task SyncAvlAfterCommitAsync(Product product, CancellationToken ct)
    {
        try
        {
            _avl.UpsertProduct(product);
        }
        catch
        {
            await _avl.RebuildFromDatabaseAsync(_db, ct);
        }
    }

    private static ProductSummaryDto MapSummary(Product p, DateOnly today, string? matchType = null)
    {
        var saleable = p.Batches.Where(b => b.IsEligibleForSale(today)).Sum(b => b.QuantityAvailable);
        string availability = !p.IsActive
            ? "inactive"
            : saleable > 0m
                ? "in_stock"
                : p.Batches.Any(b => b.QuantityAvailable > 0m && b.Status is BatchStatuses.Quarantined or BatchStatuses.Recalled)
                    ? "blocked_stock_only"
                    : "out_of_stock";

        return new ProductSummaryDto(
            p.ProductId.ToString(),
            p.ProductCode,
            p.Barcode,
            p.BrandName,
            p.GenericName,
            p.Strength,
            p.DosageForm,
            p.PackSize,
            p.UnitOfMeasure,
            p.Manufacturer,
            p.Category,
            p.PrescriptionClass,
            Formatting.Money(p.SalePrice),
            p.CurrencyCode,
            p.IsActive,
            Formatting.Quantity(saleable),
            availability,
            p.Aliases.Select(a => a.AliasText).OrderBy(x => x).ToList(),
            matchType);
    }
}
