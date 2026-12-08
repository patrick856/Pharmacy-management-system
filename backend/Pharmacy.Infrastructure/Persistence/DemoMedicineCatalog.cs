using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Pharmacy.Domain.Constants;
using Pharmacy.Domain.Entities;
using Pharmacy.Domain.Search;

namespace Pharmacy.Infrastructure.Persistence;

internal static class DemoMedicineCatalog
{
    private const string CodePrefix = "MED-DEMO-";
    private const string BarcodePrefix = "DEMO-";
    private const string ResourceName = "Pharmacy.Infrastructure.Persistence.DemoMedicines.txt";

    internal static async Task SeedAsync(PharmacyDbContext db, CancellationToken ct)
    {
        var existing = await db.Products.AsNoTracking()
            .Where(p => p.ProductCode.StartsWith(CodePrefix)
                || (p.Barcode != null && p.Barcode.StartsWith(BarcodePrefix)))
            .Select(p => new { p.ProductId, p.ProductCode, p.Barcode, p.SalePrice, p.IsActive, HasBatches = p.Batches.Any() })
            .ToListAsync(ct);
        var productsByCode = existing.ToDictionary(p => p.ProductCode, StringComparer.OrdinalIgnoreCase);
        var barcodes = existing.Select(p => p.Barcode).ToHashSet(StringComparer.OrdinalIgnoreCase);

        var actorId = await db.UserAccounts.AsNoTracking()
            .Where(u => u.Username == "demo.admin")
            .Select(u => (long?)u.UserId)
            .SingleOrDefaultAsync(ct);
        var supplierIds = await db.Suppliers.AsNoTracking()
            .Where(s => s.Email == "orders@nilevalley-demo.local" || s.Email == "supply@redseamed-demo.local")
            .OrderBy(s => s.SupplierId)
            .Select(s => s.SupplierId)
            .ToListAsync(ct);

        var now = DateTime.UtcNow;
        var today = CairoClock.TodayInCairo();
        using var resource = typeof(DemoMedicineCatalog).Assembly.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException($"Missing seed resource {ResourceName}.");
        using var reader = new StreamReader(resource);

        while (await reader.ReadLineAsync(ct) is { } line)
        {
            if (string.IsNullOrWhiteSpace(line) || line.StartsWith('#')) continue;

            if (line.Split('|', StringSplitOptions.TrimEntries) is not [var genericName, var demoClass, var dosageForm, var strengths])
            {
                throw new InvalidOperationException($"Invalid demo medicine entry: {line}.");
            }

            var prescriptionClass = demoClass switch
            {
                "OTC" => PrescriptionClasses.Otc,
                "Rx" => PrescriptionClasses.PrescriptionOnly,
                _ => throw new InvalidOperationException($"Unknown demo prescription class: {demoClass}.")
            };
            var packs = PacksFor(dosageForm);

            foreach (var strength in strengths.Split(';', StringSplitOptions.TrimEntries))
            {
                for (var packIndex = 0; packIndex < packs.Length; packIndex++)
                {
                    var pack = packs[packIndex];
                    var key = KeyNormalizer.Normalize($"{genericName}|{strength}|{dosageForm}|{pack}");
                    var hash = SHA256.HashData(Encoding.UTF8.GetBytes(key));
                    var identifier = Convert.ToHexString(hash.AsSpan(0, 10));
                    var code = CodePrefix + identifier;
                    var barcode = BarcodePrefix + identifier;
                    // Keep the original lead packs at their normal stock level and sample low stock from the other sizes.
                    var lowStock = packIndex != 0 && hash[15] < 16;

                    if (productsByCode.TryGetValue(code, out var existingProduct))
                    {
                        if (actorId is long existingStockActorId && existingProduct.IsActive && !existingProduct.HasBatches
                            && string.Equals(existingProduct.Barcode, barcode, StringComparison.OrdinalIgnoreCase))
                        {
                            var batch = MakeOpeningBatch(code, hash, existingProduct.SalePrice, lowStock, existingStockActorId);
                            batch.ProductId = existingProduct.ProductId;
                            db.Batches.Add(batch);
                        }
                        continue;
                    }

                    if (!barcodes.Add(barcode)) continue;

                    var price = 25m + hash[10] % 25 + packIndex * 25m + (hash[11] % 4) * 0.25m;
                    var product = new Product
                    {
                        ProductCode = code,
                        Barcode = barcode,
                        BrandName = $"{genericName} Demo",
                        GenericName = genericName,
                        Strength = strength,
                        DosageForm = dosageForm,
                        PackSize = pack,
                        UnitOfMeasure = UnitsOfMeasure.Pack,
                        Manufacturer = "Fictional Pharma Labs",
                        Category = ProductCategories.Medicine,
                        PrescriptionClass = prescriptionClass,
                        SalePrice = price,
                        CurrencyCode = CurrencyCodes.Egp,
                        IsActive = true,
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    var alias = $"{genericName} {strength} {dosageForm} {pack}";
                    product.Aliases.Add(new ProductAlias { AliasText = alias, NormalizedAlias = KeyNormalizer.Normalize(alias) });

                    if (actorId is long userId)
                    {
                        product.Batches.Add(MakeOpeningBatch(code, hash, price, lowStock, userId));
                    }

                    db.Products.Add(product);
                }
            }
        }

        await db.SaveChangesAsync(ct);

        Batch MakeOpeningBatch(string code, byte[] hash, decimal price, bool lowStock, long userId)
        {
            var quantity = lowStock ? 1m + hash[12] % 8 : 12m + hash[12] % 49;
            var batch = new Batch
            {
                SupplierId = supplierIds.Count == 0 ? null : supplierIds[hash[13] % supplierIds.Count],
                LotNumber = $"LOT-{code[CodePrefix.Length..]}",
                ReceivedDate = today,
                ExpiryDate = today.AddDays(180 + hash[14]),
                QuantityReceived = quantity,
                QuantityAvailable = quantity,
                UnitCost = decimal.Round(price * 0.65m, 2),
                Status = BatchStatuses.Available,
                CreatedAt = now
            };
            batch.StockMovements.Add(new StockMovement
            {
                UserId = userId,
                MovementType = StockMovementTypes.Receipt,
                QuantityDelta = quantity,
                Reason = "Fictional demo medicine receipt",
                OccurredAt = now,
                SourceType = "seed",
                SourceId = code
            });
            return batch;
        }
    }

    private static string[] PacksFor(string dosageForm) => dosageForm switch
    {
        "tablet" or "chewable tablet" or "orodispersible tablet"
            or "enteric-coated tablet" or "extended-release tablet" or "sublingual tablet" =>
            ["10 tablets", "14 tablets", "28 tablets", "30 tablets", "60 tablets"],
        "capsule" or "delayed-release capsule" or "extended-release capsule" =>
            ["10 capsules", "14 capsules", "28 capsules", "30 capsules", "60 capsules"],
        "effervescent tablet" => ["10 tablets", "16 tablets", "20 tablets"],
        "oral solution" or "oral suspension" or "syrup" =>
            ["60 mL bottle", "100 mL bottle", "150 mL bottle"],
        "oral drops" => ["10 mL bottle", "15 mL bottle", "30 mL bottle"],
        "cream" or "ointment" or "gel" => ["15 g tube", "30 g tube", "50 g tube"],
        "lotion" or "shampoo" or "topical solution" =>
            ["60 mL bottle", "100 mL bottle", "150 mL bottle"],
        "eye drops" or "ear drops" => ["5 mL bottle", "10 mL bottle"],
        "nasal spray" => ["1 spray bottle", "2 spray bottles"],
        "inhaler" => ["1 inhaler", "2 inhalers"],
        "nebulizer solution" => ["10 unit-dose vials", "20 unit-dose vials"],
        "suppository" => ["5 suppositories", "10 suppositories", "12 suppositories"],
        "powder sachet" => ["10 sachets", "20 sachets", "30 sachets"],
        "patch" => ["5 patches", "10 patches", "14 patches"],
        _ => throw new InvalidOperationException($"Unknown demo medicine form: {dosageForm}.")
    };
}
