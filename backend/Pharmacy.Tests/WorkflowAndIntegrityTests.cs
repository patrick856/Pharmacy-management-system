using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Pharmacy.Application.Common;
using Pharmacy.Application.DTOs;
using Pharmacy.Application.Services;
using Pharmacy.Domain.Constants;
using Pharmacy.Domain.Entities;
using Pharmacy.Infrastructure.Persistence;
using Pharmacy.Infrastructure.Security;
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
    public async Task MedicineSeed_UpgradesInitializedDatabaseAndPreservesStockOnRestart()
    {
        await using var db = CreateInMemoryDb();
        var role = new Role { RoleName = RoleNames.Admin };
        db.Roles.Add(role);
        await db.SaveChangesAsync();
        var passwords = new PasswordService();
        await DatabaseSeeder.SeedAsync(db, passwords);
        Assert.Equal(3340, await db.Products.CountAsync());
        Assert.Equal(0, await db.Batches.CountAsync());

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
        var today = CairoClock.TodayInCairo();
        var existingBatch = new Batch
        {
            ProductId = stockedPack.ProductId, LotNumber = "PREVIOUSLY-STOCKED",
            ReceivedDate = today.AddDays(-1), ExpiryDate = today.AddDays(180),
            QuantityReceived = 20m, QuantityAvailable = 6m, UnitCost = 15m
        };
        db.Batches.Add(existingBatch);
        await db.SaveChangesAsync();

        await DatabaseSeeder.SeedAsync(db, passwords);

        Assert.Equal(3340, await db.Products.CountAsync());
        Assert.Equal(3340, await db.Products.Select(p => p.Barcode).Distinct().CountAsync());
        Assert.Equal(3340, await db.Batches.CountAsync());
        Assert.Equal(3339, await db.StockMovements.CountAsync());
        Assert.Equal(1, await db.UserAccounts.CountAsync());
        Assert.InRange(await db.Batches.CountAsync(b => b.QuantityAvailable <= 10m), 100, 220);
        var receivedPack = await db.Products.Include(p => p.Batches).ThenInclude(b => b.StockMovements)
            .SingleAsync(p => p.GenericName == "Cetirizine" && p.Strength == "10 mg" && p.PackSize == "14 tablets");
        var receivedBatch = Assert.Single(receivedPack.Batches);
        Assert.Equal(receivedBatch.QuantityReceived, Assert.Single(receivedBatch.StockMovements).QuantityDelta);

        await DatabaseSeeder.SeedAsync(db, passwords);

        Assert.Equal(3340, await db.Products.CountAsync());
        Assert.Equal(3339, await db.StockMovements.CountAsync());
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

    [Theory]
    [InlineData(false, false)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task QuarantineRelease_AllowsAnyAdminAndBlocksExpiredBatches(bool requested, bool expired)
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
                invService.ApproveReleaseAsync(quarantined.BatchId, "QA verified (fictional)", admin.UserId, CancellationToken.None));
            Assert.Equal(409, error.StatusCode);
            Assert.Equal(BatchStatuses.Quarantined, quarantined.Status);
            Assert.True(quarantined.ReleaseRequested);
            return;
        }

        var released = await invService.ApproveReleaseAsync(quarantined.BatchId, "QA verified (fictional)", admin.UserId, CancellationToken.None);
        Assert.Equal(BatchStatuses.Available, released.Status);
        Assert.False(released.ReleaseRequested);
        Assert.Null(quarantined.ReleaseRequestedBy);
        var action = requested ? "batch.release_approved" : "batch.released";
        Assert.True(await db.AuditLogs.AnyAsync(log => log.Action == action && log.ActorUserId == admin.UserId));
    }
}
