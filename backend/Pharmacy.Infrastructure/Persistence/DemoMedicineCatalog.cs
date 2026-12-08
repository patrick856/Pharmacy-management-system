using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Pharmacy.Domain.Constants;
using Pharmacy.Domain.Entities;
using Pharmacy.Domain.Search;

namespace Pharmacy.Infrastructure.Persistence;

internal static class DemoMedicineCatalog
{
    private const int TargetIndexKeys = 15_000;
    private const string CodePrefix = "MED-DEMO-";
    private const string BarcodePrefix = "DEMO-";
    private const string ResourceName = "Pharmacy.Infrastructure.Persistence.DemoMedicines.txt";

    internal static async Task SeedAsync(PharmacyDbContext db, CancellationToken ct)
    {
        var products = await db.Products.Include(product => product.Aliases).ToListAsync(ct);
        var byCode = products.ToDictionary(product => product.ProductCode, StringComparer.OrdinalIgnoreCase);
        var barcodes = products.Select(product => product.Barcode).ToHashSet(StringComparer.OrdinalIgnoreCase);

        var actorId = await db.UserAccounts.AsNoTracking()
            .Where(user => user.Username == "demo.admin")
            .Select(user => (long?)user.UserId)
            .SingleOrDefaultAsync(ct);
        var stockedProducts = actorId.HasValue
            ? (await db.Batches.Select(batch => batch.ProductId).Distinct().ToListAsync(ct)).ToHashSet()
            : new HashSet<long>();
        var supplierIds = await db.Suppliers.AsNoTracking()
            .Where(supplier => supplier.Email == "orders@nilevalley-demo.local" || supplier.Email == "supply@redseamed-demo.local")
            .OrderBy(supplier => supplier.SupplierId)
            .Select(supplier => supplier.SupplierId)
            .ToListAsync(ct);

        var now = DateTime.UtcNow;
        var today = CairoClock.DateInCairo(now);
        var retained = new HashSet<Product>();
        var strengthsByName = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);

        using var resource = typeof(DemoMedicineCatalog).Assembly.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException($"Missing seed resource {ResourceName}.");
        using var reader = new StreamReader(resource);

        while (await reader.ReadLineAsync(ct) is { } line)
        {
            if (string.IsNullOrWhiteSpace(line) || line.StartsWith('#')) continue;

            if (line.Split('|', StringSplitOptions.TrimEntries) is not [var name, var demoClass, var form, var strengths])
                throw new InvalidOperationException($"Invalid seed medicine entry: {line}.");

            var prescriptionClass = demoClass switch
            {
                "OTC" => PrescriptionClasses.Otc,
                "Rx" => PrescriptionClasses.PrescriptionOnly,
                _ => throw new InvalidOperationException($"Unknown seed prescription class: {demoClass}.")
            };
            var packs = PacksFor(form);
            var nameKey = KeyNormalizer.Normalize(name);
            if (!strengthsByName.TryGetValue(nameKey, out var selectedStrengths))
                strengthsByName[nameKey] = selectedStrengths = new HashSet<string>(StringComparer.Ordinal);

            foreach (var strength in strengths.Split(';', StringSplitOptions.TrimEntries))
            {
                var strengthKey = KeyNormalizer.Normalize(strength);
                var keep = selectedStrengths.Count < 3 && selectedStrengths.Add(strengthKey);
                for (var packIndex = 0; packIndex < packs.Length; packIndex++)
                {
                    var pack = packs[packIndex];
                    var hash = MedicineHash(name, strength, form, pack);
                    var identifier = Convert.ToHexString(hash.AsSpan(0, 10));
                    if (keep && packIndex == 0)
                    {
                        AddOrStock(name, strength, form, pack, prescriptionClass, hash, identifier);
                    }
                    else if (byCode.TryGetValue(CodePrefix + identifier, out var surplus)
                        && string.Equals(surplus.Barcode, BarcodePrefix + identifier, StringComparison.OrdinalIgnoreCase)
                        && KeyNormalizer.Normalize(surplus.BrandName) == nameKey
                        && KeyNormalizer.Normalize(surplus.GenericName) == nameKey
                        && surplus.Strength == strength && surplus.DosageForm == form && surplus.PackSize == pack
                        && surplus.IsActive && !retained.Contains(surplus))
                    {
                        // Retire only matching starter SKUs while preserving stock and historical references.
                        surplus.IsActive = false;
                        surplus.UpdatedAt = now;
                    }
                }
            }
        }

        var active = products.Concat(retained).Where(product => product.IsActive).Distinct().ToArray();
        var keys = active.SelectMany(IndexKeys).ToHashSet(StringComparer.Ordinal);
        var names = active.Select(product => KeyNormalizer.Normalize(product.BrandName)).ToHashSet(StringComparer.Ordinal);
        foreach (var name in SyntheticNames())
        {
            if (keys.Count >= TargetIndexKeys) break;
            if (!names.Add(KeyNormalizer.Normalize(name))) continue;

            const string pack = "10 tablets";
            // Use fewer optional search terms for the last fixture when fewer than four keys remain.
            var remaining = TargetIndexKeys - keys.Count;
            var form = remaining >= 2 ? "tablet" : null;
            var strength = remaining >= 3 ? "10 mg" : null;
            var hash = MedicineHash(name, strength, form, pack);
            var identifier = Convert.ToHexString(hash.AsSpan(0, 10));
            var added = AddOrStock(name, strength, form, pack, PrescriptionClasses.PrescriptionOnly, hash, identifier,
                includeAlias: remaining >= 4);
            if (added?.IsActive == true) keys.UnionWith(IndexKeys(added));
        }

        // A catalogue may already meet the key target when an administrator is first added.
        // Backfill previously generated products that are still active and have no opening batch.
        foreach (var product in products.Where(product => product.IsActive
            && product.ProductCode.StartsWith(CodePrefix, StringComparison.Ordinal)
            && string.Equals(product.Barcode, BarcodePrefix + product.ProductCode[CodePrefix.Length..], StringComparison.OrdinalIgnoreCase)))
        {
            var hash = MedicineHash(product.GenericName ?? product.BrandName, product.Strength, product.DosageForm, product.PackSize);
            if (product.ProductCode == CodePrefix + Convert.ToHexString(hash.AsSpan(0, 10))) StockExisting(product, hash);
        }

        await db.SaveChangesAsync(ct);

        Product? AddOrStock(string name, string? strength, string? form, string pack, string prescriptionClass,
            byte[] hash, string identifier, bool includeAlias = true)
        {
            var code = CodePrefix + identifier;
            if (byCode.TryGetValue(code, out var product))
            {
                retained.Add(product);
                return product;
            }

            var barcode = BarcodePrefix + identifier;
            if (!barcodes.Add(barcode)) return null;

            product = new Product
            {
                ProductCode = code,
                Barcode = barcode,
                BrandName = name,
                GenericName = name,
                Strength = strength,
                DosageForm = form,
                PackSize = pack,
                UnitOfMeasure = UnitsOfMeasure.Pack,
                Manufacturer = "Pharma Labs",
                Category = ProductCategories.Medicine,
                PrescriptionClass = prescriptionClass,
                SalePrice = 25m + hash[10] % 25 + (hash[11] % 4) * 0.25m,
                CurrencyCode = CurrencyCodes.Egp,
                IsActive = true,
                CreatedAt = now,
                UpdatedAt = now
            };
            if (includeAlias)
            {
                var alias = $"{name} {strength} {form} {pack}";
                product.Aliases.Add(new ProductAlias { AliasText = alias, NormalizedAlias = KeyNormalizer.Normalize(alias) });
            }
            if (actorId is long userId) product.Batches.Add(MakeOpeningBatch(product, hash, userId));

            byCode.Add(code, product);
            db.Products.Add(product);
            retained.Add(product);
            return product;
        }

        void StockExisting(Product product, byte[] hash)
        {
            if (actorId is not long userId || !stockedProducts.Add(product.ProductId)) return;

            var batch = MakeOpeningBatch(product, hash, userId);
            batch.ProductId = product.ProductId;
            db.Batches.Add(batch);
        }

        Batch MakeOpeningBatch(Product product, byte[] hash, long userId)
        {
            var quantity = hash[15] < 13 ? 1m + hash[12] % 8 : 12m + hash[12] % 49;
            var batch = new Batch
            {
                SupplierId = supplierIds.Count == 0 ? null : supplierIds[hash[13] % supplierIds.Count],
                LotNumber = $"LOT-{product.ProductCode[CodePrefix.Length..]}",
                ReceivedDate = today,
                ExpiryDate = today.AddDays(180 + hash[14]),
                QuantityReceived = quantity,
                QuantityAvailable = quantity,
                UnitCost = decimal.Round(product.SalePrice * 0.65m, 2),
                Status = BatchStatuses.Available,
                CreatedAt = now
            };
            batch.StockMovements.Add(new StockMovement
            {
                UserId = userId,
                MovementType = StockMovementTypes.Receipt,
                QuantityDelta = quantity,
                Reason = "Opening stock receipt",
                OccurredAt = now,
                SourceType = "seed",
                SourceId = product.ProductCode
            });
            return batch;
        }
    }

    private static byte[] MedicineHash(string name, string? strength, string? form, string? pack) =>
        SHA256.HashData(Encoding.UTF8.GetBytes(KeyNormalizer.Normalize($"{name}|{strength}|{form}|{pack}")));

    private static IEnumerable<string> IndexKeys(Product product) =>
        KeyNormalizer.BuildProductKeys(product.BrandName, product.GenericName, product.Strength, product.DosageForm,
            product.Aliases.Select(alias => alias.AliasText));

    private static IEnumerable<string> SyntheticNames()
    {
        // These constructed names are catalogue fixtures, not sourced drug names.
        string[] starts = ["Avel", "Beral", "Cenor", "Delan", "Evir", "Falen", "Gavor", "Henal",
            "Ibero", "Jovar", "Keral", "Liven", "Marel", "Noval", "Ovar", "Pelor",
            "Quaren", "Roval", "Saren", "Taver", "Ulen", "Varen", "Weral", "Xavor", "Yoren", "Zeval"];
        string[] links = ["be", "di", "fa", "ge", "ha", "jo", "ke", "li", "ma", "na", "pe", "ri",
            "si", "ta", "vo", "we", "za", "chi", "dra", "fle", "kri", "plo", "sve", "tre"];
        string[] endings = ["dalen", "fenor", "goven", "karin", "lavan", "melor", "naril", "sovel"];

        foreach (var ending in endings)
        foreach (var link in links)
        foreach (var start in starts)
            yield return start + link + ending;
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
