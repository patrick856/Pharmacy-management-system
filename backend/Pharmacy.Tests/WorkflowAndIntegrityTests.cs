using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using Pharmacy.Application.Common;
using Pharmacy.Application.DTOs;
using Pharmacy.Application.Services;
using Pharmacy.Domain.Constants;
using Pharmacy.Domain.Entities;
using Pharmacy.Domain.Search;
using Pharmacy.Infrastructure.Persistence;
using Pharmacy.Infrastructure.Security;
using Pharmacy.Infrastructure.Search;
using Xunit;

namespace Pharmacy.Tests;

public sealed class WorkflowAndIntegrityTests
{
    private static PharmacyDbContext CreateInMemoryDb()
    {
        var options = new DbContextOptionsBuilder<PharmacyDbContext>()
            .UseInMemoryDatabase($"pharmacy_test_{Guid.NewGuid()}")
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new PharmacyDbContext(options);
    }

    [Fact]
    public async Task ProductSearch_PanadolPrefixReturnsBothProductsAcrossPages()
    {
        await using var db = CreateInMemoryDb();
        await DatabaseSeeder.SeedAsync(db, new PasswordService());
        var index = new AvlProductIndexService();
        await index.RebuildFromDatabaseAsync(db);
        var service = new ProductService(db, index, new AuditService(db));

        var (first, meta) = await service.SearchAsync("  PANADOL ", "exact", "medicine", true, 1, 1, default);
        var (second, _) = await service.SearchAsync("panadol", "exact", "medicine", true, 2, 1, default);
        Assert.Equal(2, meta.TotalItems);
        Assert.True(first.AvlComparisons <= first.AvlTreeHeight);
        Assert.True(first.AvlPrefixChecks > 0);
        Assert.Equal("Panadol Advance", Assert.Single(first.Items).BrandName);
        var extra = Assert.Single(second.Items);
        Assert.Equal("Panadol Extra", extra.BrandName);
        Assert.Equal("prefix", extra.SearchMatchType);

        var (exact, _) = await service.SearchAsync("panadol extra", "exact", "medicine", true, 1, 10, default);
        Assert.Equal("exact", Assert.Single(exact.Items).SearchMatchType);

        var (fallback, _) = await service.SearchAsync("panadok", "exact", "medicine", true, 1, 10, default);
        var next = Assert.Single(fallback.Items);
        Assert.Equal("Panadol Advance", next.BrandName);
        Assert.Equal("successor", next.SearchMatchType);
    }

    [Fact]
    public async Task ProductIndex_AllSeededPrefixesAndShortQueriesMatchSortedReference()
    {
        await using var db = CreateInMemoryDb();
        await DatabaseSeeder.SeedAsync(db, new PasswordService());
        var index = new AvlProductIndexService();
        await index.RebuildFromDatabaseAsync(db);

        var products = await db.Products.AsNoTracking().Include(p => p.Aliases).Where(p => p.IsActive).ToListAsync();
        var idsByKey = products.SelectMany(product => KeyNormalizer.BuildProductKeys(
                product.BrandName, product.GenericName, product.Strength, product.DosageForm, product.Aliases.Select(a => a.AliasText))
            .Select(key => (Key: key, product.ProductId)))
            .ToLookup(entry => entry.Key, entry => entry.ProductId, StringComparer.Ordinal);
        var keys = idsByKey.Select(group => group.Key).Order(StringComparer.Ordinal).ToArray();
        var (keyCount, height, isBalanced) = index.GetStats();
        Assert.True(isBalanced);
        Assert.Equal(keys.Length, keyCount);
        Assert.True(keyCount >= 15_000);

        var prefixes = keys.SelectMany(key => Enumerable.Range(1, key.Length)
            .Where(length => !char.IsHighSurrogate(key[length - 1]))
            .Select(length => KeyNormalizer.Normalize(key[..length])));
        const string letters = "abcdefghijklmnopqrstuvwxyz";
        var pairs = from first in letters from second in letters select $"{first}{second}";
        foreach (var query in prefixes.Concat(pairs).Append("zzzzzz").Distinct(StringComparer.Ordinal))
        {
            int position = Array.BinarySearch(keys, query, StringComparer.Ordinal);
            int start = position >= 0 ? position : ~position;
            var matchingKeys = keys.Skip(start).TakeWhile(key => key.StartsWith(query, StringComparison.Ordinal)).ToArray();
            bool successor = matchingKeys.Length == 0 && start < keys.Length;
            var expectedIds = (successor ? idsByKey[keys[start]] : matchingKeys.SelectMany(key => idsByKey[key]))
                .Distinct().Order().ToArray();
            var result = index.SearchPrefixOrSuccessor(query);

            Assert.True(result.Comparisons > 0 && result.Comparisons <= height,
                $"Query '{query}' took {result.Comparisons} comparisons for height {height}.");
            Assert.Equal(expectedIds, result.ProductIds);
            Assert.Equal(successor, result.IsSuccessor);
            Assert.Equal(!successor && expectedIds.Length > idsByKey[query].Count(), result.IsPrefix);
            Assert.Equal(matchingKeys.Length + (start + matchingKeys.Length < keys.Length ? 1 : 0), result.PrefixChecks);
        }
    }

    [Fact]
    public async Task RecentSalesSeed_CoversFourteenDaysAndKeepsBalancesOnRestart()
    {
        await using var db = CreateInMemoryDb();
        var passwords = new PasswordService();
        await DatabaseSeeder.SeedAsync(db, passwords);

        var sales = await db.Sales.Include(sale => sale.Payment)
            .Include(sale => sale.Lines).ThenInclude(line => line.Allocations).ThenInclude(allocation => allocation.StockMovement)
            .ToListAsync();
        Assert.Equal(14, sales.Select(sale => CairoClock.DateInCairo(sale.CreatedAt)).Distinct().Count());
        Assert.All(sales, sale =>
        {
            Assert.Equal(sale.GrandTotal, sale.Payment.Amount);
            Assert.Equal(sale.GrandTotal, sale.Lines.Sum(line => line.LineTotal));
            Assert.All(sale.Lines, line =>
            {
                var allocation = Assert.Single(line.Allocations);
                Assert.Equal(line.Quantity, allocation.QuantityAllocated);
                Assert.Equal(-line.Quantity, allocation.StockMovement.QuantityDelta);
            });
        });

        var historicalBatches = await db.Batches.Where(batch => batch.LotNumber.StartsWith("HISTORY-"))
            .Include(batch => batch.StockMovements).ToListAsync();
        Assert.NotEmpty(historicalBatches);
        Assert.All(historicalBatches, batch =>
        {
            Assert.Equal(0m, batch.QuantityAvailable);
            Assert.Equal(0m, batch.StockMovements.Sum(movement => movement.QuantityDelta));
        });

        await DatabaseSeeder.SeedAsync(db, passwords);
        Assert.Equal(sales.Count, await db.Sales.CountAsync());
    }

    [Fact]
    public async Task MedicineSeed_UpgradesInitializedDatabaseAndPreservesStockOnRestart()
    {
        await using var db = CreateInMemoryDb();
        var role = new Role { RoleName = RoleNames.Admin };
        db.Roles.Add(role);
        await db.SaveChangesAsync();
        var passwords = new PasswordService();
        await DatabaseSeeder.SeedAsync(db, passwords);
        var productCount = await db.Products.CountAsync();
        var index = new AvlProductIndexService();
        await index.RebuildFromDatabaseAsync(db);
        Assert.Equal(15_000, index.GetStats().KeyCount);
        Assert.Equal(0, await db.Batches.CountAsync());
        var groups = (await db.Products.ToListAsync()).GroupBy(product => KeyNormalizer.Normalize(product.BrandName));
        Assert.All(groups, group =>
        {
            Assert.InRange(group.Count(), 1, 3);
            Assert.Equal(group.Count(), group.Select(product => KeyNormalizer.Normalize(product.Strength)).Distinct().Count());
        });

        var admin = new UserAccount
        {
            Username = "demo.admin",
            FullName = "Existing Demo Admin",
            Role = role
        };
        db.UserAccounts.Add(admin);
        await db.SaveChangesAsync();

        var stockedPack = await db.Products
            .SingleAsync(p => p.GenericName == "Cetirizine" && p.Strength == "10 mg" && p.PackSize == "10 tablets");
        var legacyHash = SHA256.HashData(Encoding.UTF8.GetBytes(KeyNormalizer.Normalize("Cetirizine|10 mg|tablet|14 tablets")));
        var legacyId = Convert.ToHexString(legacyHash.AsSpan(0, 10));
        var redundantPack = new Product
        {
            ProductCode = "MED-DEMO-" + legacyId, Barcode = "DEMO-" + legacyId,
            BrandName = "Cetirizine", GenericName = "Cetirizine", Strength = "10 mg", DosageForm = "tablet",
            PackSize = "14 tablets", SalePrice = 50m, IsActive = true
        };
        db.Products.Add(redundantPack);
        var today = CairoClock.TodayInCairo();
        var existingBatch = new Batch
        {
            ProductId = stockedPack.ProductId, LotNumber = "PREVIOUSLY-STOCKED",
            ReceivedDate = today.AddDays(-1), ExpiryDate = today.AddDays(180),
            QuantityReceived = 20m, QuantityAvailable = 6m, UnitCost = 15m
        };
        db.Batches.Add(existingBatch);
        db.Batches.Add(new Batch
        {
            Product = redundantPack, LotNumber = "LEGACY-PACK", ReceivedDate = today.AddDays(-1),
            ExpiryDate = today.AddDays(180), QuantityReceived = 12m, QuantityAvailable = 12m, UnitCost = 15m
        });
        await db.SaveChangesAsync();

        await DatabaseSeeder.SeedAsync(db, passwords);

        Assert.False(redundantPack.IsActive);
        Assert.Equal(productCount, await db.Products.CountAsync(product => product.IsActive));
        Assert.Equal(productCount + 1, await db.Products.Select(p => p.Barcode).Distinct().CountAsync());
        Assert.Equal(productCount + 1, await db.Batches.CountAsync());
        Assert.Equal(productCount - 1, await db.StockMovements.CountAsync());
        Assert.Equal(1, await db.UserAccounts.CountAsync());
        Assert.InRange(await db.Batches.CountAsync(b => b.QuantityAvailable <= 10m), productCount / 30, productCount / 12);
        var receivedPack = await db.Products.Include(p => p.Batches).ThenInclude(b => b.StockMovements)
            .SingleAsync(p => p.GenericName == "Cetirizine" && p.Strength == "5 mg" && p.PackSize == "10 tablets");
        var receivedBatch = Assert.Single(receivedPack.Batches);
        Assert.Equal(receivedBatch.QuantityReceived, Assert.Single(receivedBatch.StockMovements).QuantityDelta);

        await DatabaseSeeder.SeedAsync(db, passwords);

        Assert.Equal(productCount + 1, await db.Products.CountAsync());
        Assert.Equal(productCount - 1, await db.StockMovements.CountAsync());
        Assert.Equal(6m, await db.Batches.Where(b => b.ProductId == stockedPack.ProductId)
            .Select(b => b.QuantityAvailable).SingleAsync());
    }

    [Fact]
    public async Task Checkout_UsesFefoAndExcludesExpiredAndQuarantinedBatches()
    {
        await using var db = CreateInMemoryDb();
        var passwords = new PasswordService();
        await DatabaseSeeder.SeedAsync(db, passwords);

        var pharmacist = await db.UserAccounts.Include(u => u.Role).FirstAsync(u => u.Role.RoleName == RoleNames.Pharmacist);
        var product = await db.Products.FirstAsync(p => p.ProductCode == "MED-001"); // has 12 units expiring in 40d, 50 units in 420d
        var sales = new SalesService(db, new AuditService(db));

        var sale = await sales.CheckoutAsync(
            new CheckoutRequest(null, new[] { new CheckoutLineInput(product.ProductId.ToString(), "15") }, PaymentMethods.Cash),
            pharmacist.UserId,
            CancellationToken.None);

        Assert.Equal(SaleStatuses.Completed, sale.SaleStatus);
        Assert.Equal("825.00", sale.GrandTotal);
        Assert.Single(sale.Lines);
        Assert.Equal(2, sale.Lines[0].Allocations.Count);
        Assert.Equal("LOT-PN-27A", sale.Lines[0].Allocations[0].LotNumber);
        Assert.Equal("12", sale.Lines[0].Allocations[0].QuantityAllocated);
        Assert.Equal("LOT-PN-28B", sale.Lines[0].Allocations[1].LotNumber);
        Assert.Equal("3", sale.Lines[0].Allocations[1].QuantityAllocated);
    }

    [Fact]
    public async Task QuarantineMedicineStock_BlocksSaleableBatchesAndAuditsOnce()
    {
        await using var db = CreateInMemoryDb();
        await DatabaseSeeder.SeedAsync(db, new PasswordService());
        var admin = await db.UserAccounts.FirstAsync(u => u.Role.RoleName == RoleNames.Admin);
        var pharmacist = await db.UserAccounts.FirstAsync(u => u.Role.RoleName == RoleNames.Pharmacist);
        var product = await db.Products.Include(p => p.Batches).FirstAsync(p => p.ProductCode == "MED-001");
        var today = CairoClock.TodayInCairo();
        var before = product.Batches.ToDictionary(b => b.BatchId, b => (b.Status, b.QuantityAvailable, b.IsEligibleForSale(today)));
        Assert.True(before.Values.Count(batch => batch.Item3) >= 2);
        var audit = new AuditService(db);
        var service = new ProductService(db, new AvlProductIndexService(), audit);

        var updated = await service.QuarantineStockAsync(product.ProductId, "Packaging damage", admin.UserId, default);
        Assert.True(updated.IsActive);
        Assert.Equal("blocked_stock_only", updated.Availability);
        foreach (var batch in product.Batches)
        {
            var (status, quantity, wasSaleable) = before[batch.BatchId];
            Assert.Equal(wasSaleable ? BatchStatuses.Quarantined : status, batch.Status);
            Assert.Equal(quantity, batch.QuantityAvailable);
        }

        await service.QuarantineStockAsync(product.ProductId, "Packaging damage", admin.UserId, default);
        var entry = await db.AuditLogs.SingleAsync(log => log.Action == "product.stock_quarantined");
        Assert.Equal("Packaging damage", entry.Reason);
        Assert.Equal(admin.UserId, entry.ActorUserId);

        var error = await Assert.ThrowsAsync<AppException>(() => new SalesService(db, audit).CheckoutAsync(
            new CheckoutRequest(null, [new CheckoutLineInput(updated.Id, "1")], PaymentMethods.Cash), pharmacist.UserId, default));
        Assert.Equal("INSUFFICIENT_STOCK", error.Code);
    }

    [Fact]
    public async Task Checkout_BlockedQuarantinedBatchOnly_ThrowsConflict()
    {
        await using var db = CreateInMemoryDb();
        await DatabaseSeeder.SeedAsync(db, new PasswordService());

        var pharmacist = await db.UserAccounts.Include(u => u.Role).FirstAsync(u => u.Role.RoleName == RoleNames.Pharmacist);
        var brufen = await db.Products.FirstAsync(p => p.ProductCode == "MED-004"); // only batch is quarantined
        var sales = new SalesService(db, new AuditService(db));

        var ex = await Assert.ThrowsAsync<AppException>(() =>
            sales.CheckoutAsync(new CheckoutRequest(null, new[] { new CheckoutLineInput(brufen.ProductId.ToString(), "1") }, PaymentMethods.Card),
                pharmacist.UserId, CancellationToken.None));

        Assert.Equal(409, ex.StatusCode);
        Assert.Equal("INSUFFICIENT_STOCK", ex.Code);
    }

    [Fact]
    public async Task Prescription_ReviewAndPartialDispense_TracksRemainingAndBlocksOverDispense()
    {
        await using var db = CreateInMemoryDb();
        await DatabaseSeeder.SeedAsync(db, new PasswordService());

        var pharmacist = await db.UserAccounts.Include(u => u.Role).FirstAsync(u => u.Role.RoleName == RoleNames.Pharmacist);
        var rx = await db.Prescriptions.Include(p => p.Lines).FirstAsync();
        var service = new PrescriptionService(db, new AuditService(db));

        // Cannot dispense before review
        await Assert.ThrowsAsync<AppException>(() => service.DispenseAsync(
            rx.PrescriptionId,
            new CreateDispenseRequest(null, new[] { new DispenseLineInput(rx.Lines.First().PrescriptionLineId.ToString(), rx.Lines.First().ProductId!.Value.ToString(), "1") }),
            pharmacist.UserId, CancellationToken.None));

        await service.ReviewAsync(rx.PrescriptionId, new ReviewPrescriptionRequest(PrescriptionStatuses.Ready, "Reviewed"), pharmacist.UserId, CancellationToken.None);

        var partial = await service.DispenseAsync(
            rx.PrescriptionId,
            new CreateDispenseRequest("Partial fill", new[] { new DispenseLineInput(rx.Lines.First().PrescriptionLineId.ToString(), rx.Lines.First().ProductId!.Value.ToString(), "1") }),
            pharmacist.UserId, CancellationToken.None);

        Assert.Equal(PrescriptionStatuses.PartiallyDispensed, partial.PrescriptionStatus);
        Assert.Equal("1", partial.Lines[0].QuantityRemaining);

        // Over-dispense blocked
        await Assert.ThrowsAsync<AppException>(() => service.DispenseAsync(
            rx.PrescriptionId,
            new CreateDispenseRequest("Too much", new[] { new DispenseLineInput(rx.Lines.First().PrescriptionLineId.ToString(), rx.Lines.First().ProductId!.Value.ToString(), "2") }),
            pharmacist.UserId, CancellationToken.None));
    }

    [Fact]
    public async Task PrescriptionQueue_AllowsBlankNotesAndSeparatesHistory()
    {
        await using var db = CreateInMemoryDb();
        await DatabaseSeeder.SeedAsync(db, new PasswordService());
        var pharmacist = await db.UserAccounts.FirstAsync(u => u.Username == "demo.pharmacist");
        var product = await db.Products.FirstAsync(p => p.ProductCode == "MED-003");
        var service = new PrescriptionService(db, new AuditService(db));
        var ct = CancellationToken.None;
        var request = new CreatePrescriptionRequest(new PatientInput("Queue Test Patient", null), null, null, null,
            [new CreatePrescriptionLineInput(product.ProductId.ToString(), null, null, "1")]);

        var active = await service.CreateAsync(request, pharmacist.UserId, ct);
        var dispensed = await service.CreateAsync(request, pharmacist.UserId, ct);
        var cancelled = await service.CreateAsync(request, pharmacist.UserId, ct);
        var dispensedId = long.Parse(dispensed.Id);
        var cancelledId = long.Parse(cancelled.Id);
        (await db.Prescriptions.SingleAsync(p => p.PrescriptionId == dispensedId, ct)).PrescriptionStatus = PrescriptionStatuses.Dispensed;
        (await db.Prescriptions.SingleAsync(p => p.PrescriptionId == cancelledId, ct)).PrescriptionStatus = PrescriptionStatuses.Cancelled;
        await db.SaveChangesAsync(ct);

        Assert.Equal(PrescriptionSources.ManualEntry, active.Source);
        var line = Assert.Single(active.Lines);
        Assert.Contains(product.BrandName, line.PrescribedItemText);
        Assert.Empty(line.DirectionsText);

        var activeQueue = await service.GetQueueAsync("active", "Queue Test Patient", 1, 20, true, ct);
        var dispensedHistory = await service.GetQueueAsync(PrescriptionStatuses.Dispensed, null, 1, 20, true, ct);
        var cancelledHistory = await service.GetQueueAsync(PrescriptionStatuses.Cancelled, null, 1, 20, true, ct);

        Assert.Equal(active.Id, Assert.Single(activeQueue.Items).Id);
        Assert.Equal(dispensed.Id, Assert.Single(dispensedHistory.Items).Id);
        Assert.Equal(cancelled.Id, Assert.Single(cancelledHistory.Items).Id);

        var unfilteredActiveQueue = await service.GetQueueAsync("active", null, 1, 20, true, ct);
        var dashboardQueue = await service.GetAggregateQueueAsync(ct, activeOnly: true);
        Assert.Equal(unfilteredActiveQueue.Meta.TotalItems, dashboardQueue.TotalCount);
        Assert.DoesNotContain(PrescriptionStatuses.Dispensed, dashboardQueue.CountsByStatus.Keys);
        Assert.DoesNotContain(PrescriptionStatuses.Cancelled, dashboardQueue.CountsByStatus.Keys);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("SUPPLIER-LOT")]
    public async Task ConfirmReceipt_RecordsLotAndAddsReceivedQuantityToStock(string? supplierLot)
    {
        await using var db = CreateInMemoryDb();
        await DatabaseSeeder.SeedAsync(db, new PasswordService());
        var pharmacist = await db.UserAccounts.FirstAsync(u => u.Username == "demo.pharmacist");
        var product = await db.Products.FirstAsync(p => p.ProductCode == "MED-001");
        var supplier = await db.Suppliers.FirstAsync();
        var purchasing = new PurchasingService(db, new AuditService(db));
        var ct = CancellationToken.None;
        var today = CairoClock.TodayInCairo();
        var productId = product.ProductId.ToString();

        var order = await purchasing.CreatePurchaseOrderAsync(
            new CreatePurchaseOrderRequest(supplier.SupplierId.ToString(), null, null, null,
                [new PurchaseOrderLineInput(productId, "3")]), pharmacist.UserId, ct);
        var orderId = long.Parse(order.Id);
        await purchasing.SubmitPurchaseOrderAsync(orderId, pharmacist.UserId, ct);
        var draft = await purchasing.CreateDraftReceiptAsync(orderId, new CreateGoodsReceiptRequest(null), pharmacist.UserId, ct);

        var receipt = await purchasing.ConfirmReceiptAsync(long.Parse(draft.Id),
            new ConfirmGoodsReceiptRequest([
                new ConfirmGoodsReceiptLineInput(Assert.Single(order.Lines).Id, productId, supplierLot,
                    Formatting.Date(today), Formatting.Date(today.AddDays(90)), "2", "11.50", null)
            ]), pharmacist.UserId, ct);

        Assert.Equal(GoodsReceiptStatuses.Confirmed, receipt.Status);
        var line = Assert.Single(receipt.Lines);
        Assert.Equal(supplierLot ?? $"GR-{draft.Id}-1", line.LotNumber);
        var batchId = long.Parse(line.BatchId);
        var batch = await db.Batches.SingleAsync(b => b.BatchId == batchId);
        Assert.Equal(2m, batch.QuantityAvailable);
        Assert.True(batch.IsEligibleForSale(today));
        var movement = await db.StockMovements.SingleAsync(m => m.BatchId == batchId);
        Assert.Equal(StockMovementTypes.Receipt, movement.MovementType);
        Assert.Equal(2m, movement.QuantityDelta);
        Assert.Equal(PurchaseOrderStatuses.PartiallyReceived, (await purchasing.GetPurchaseOrderAsync(orderId, ct)).OrderStatus);
    }

    [Theory]
    [InlineData(false, false, null)]
    [InlineData(true, false, "   ")]
    [InlineData(true, false, "  QA verified  ")]
    [InlineData(true, true, null)]
    public async Task QuarantineRelease_AllowsAnyAdminAndBlocksExpiredBatches(bool requested, bool expired, string? reason)
    {
        await using var db = CreateInMemoryDb();
        await DatabaseSeeder.SeedAsync(db, new PasswordService());

        var admin = await db.UserAccounts.Include(u => u.Role).FirstAsync(u => u.Username == "demo.admin");
        var quarantined = await db.Batches.FirstAsync(b => b.Status == BatchStatuses.Quarantined);
        quarantined.ReleaseRequested = requested;
        quarantined.ReleaseRequestedBy = requested ? admin.UserId : null;
        quarantined.ExpiryDate = CairoClock.TodayInCairo().AddDays(expired ? 0 : 1);
        await db.SaveChangesAsync();
        var invService = new InventoryService(db, new AuditService(db));

        if (expired)
        {
            var error = await Assert.ThrowsAsync<AppException>(() =>
                invService.ApproveReleaseAsync(quarantined.BatchId, reason, admin.UserId, CancellationToken.None));
            Assert.Equal(409, error.StatusCode);
            Assert.Equal(BatchStatuses.Quarantined, quarantined.Status);
            Assert.True(quarantined.ReleaseRequested);
            return;
        }

        var released = await invService.ApproveReleaseAsync(quarantined.BatchId, reason, admin.UserId, CancellationToken.None);
        Assert.Equal(BatchStatuses.Available, released.Status);
        Assert.False(released.ReleaseRequested);
        Assert.Null(quarantined.ReleaseRequestedBy);
        var action = requested ? "batch.release_approved" : "batch.released";
        var audit = await db.AuditLogs.SingleAsync(log => log.Action == action && log.ActorUserId == admin.UserId);
        Assert.Equal(string.IsNullOrWhiteSpace(reason) ? null : reason.Trim(), audit.Reason);
    }
}
