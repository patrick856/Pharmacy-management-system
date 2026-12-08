using Microsoft.EntityFrameworkCore;
using Pharmacy.Domain.Constants;
using Pharmacy.Domain.Entities;

namespace Pharmacy.Infrastructure.Persistence;

internal static class RecentSalesSeed
{
    private const string SeedId = "recent-sales-v1";

    public static async Task SeedAsync(PharmacyDbContext db, CancellationToken ct)
    {
        if (await db.AuditLogs.AnyAsync(log => log.Action == "system.seeded" && log.TargetId == SeedId, ct))
            return;

        var pharmacist = await db.UserAccounts.AsNoTracking()
            .FirstOrDefaultAsync(user => user.Username == "demo.pharmacist" && user.IsActive &&
                user.Role.RoleName == RoleNames.Pharmacist, ct);
        if (pharmacist is null) return;

        string[] productCodes = ["MED-001", "MED-002", "MED-004", "SUP-001", "SUP-002", "CAR-001"];
        var products = await db.Products.AsNoTracking()
            .Where(product => productCodes.Contains(product.ProductCode) && product.IsActive &&
                product.SalePrice > 0 && product.PrescriptionClass != PrescriptionClasses.PrescriptionOnly)
            .OrderBy(product => product.ProductCode).ToArrayAsync(ct);
        if (products.Length == 0) return;

        var now = DateTime.UtcNow;
        var today = CairoClock.DateInCairo(now);
        var firstDay = today.AddDays(-13);
        var random = new Random(8431);
        var sales = new List<Sale>();
        for (var day = firstDay; day <= today; day = day.AddDays(1))
        {
            var start = CairoClock.StartOfDayUtc(day);
            var end = day == today ? now : CairoClock.StartOfDayUtc(day.AddDays(1));
            var count = random.Next(2, 6);
            for (var index = 0; index < count; index++)
            {
                var time = start.AddTicks((end - start).Ticks * (index + 1) / (count + 1));
                var sale = new Sale { ProcessedBy = pharmacist.UserId, CreatedAt = time };
                foreach (var product in products.OrderBy(_ => random.Next()).Take(random.Next(1, 4)))
                {
                    var quantity = random.Next(1, 4);
                    sale.Lines.Add(new SaleLine
                    {
                        ProductId = product.ProductId,
                        DescriptionSnapshot = string.Join(" ", new[] { product.BrandName, product.Strength, product.DosageForm, product.PackSize }
                            .Where(part => !string.IsNullOrWhiteSpace(part))),
                        Quantity = quantity,
                        UnitPriceSnapshot = product.SalePrice,
                        LineTotal = product.SalePrice * quantity
                    });
                }

                sale.Subtotal = sale.GrandTotal = sale.Lines.Sum(line => line.LineTotal);
                sale.Payment = new Payment
                {
                    PaymentMethod = random.Next(3) == 0 ? PaymentMethods.Card : PaymentMethods.Cash,
                    Amount = sale.GrandTotal,
                    RecordedAt = time
                };
                sales.Add(sale);
            }
        }

        var receiptDate = firstDay.AddDays(-1);
        var receiptTime = CairoClock.StartOfDayUtc(receiptDate);
        var batches = sales.SelectMany(sale => sale.Lines).GroupBy(line => line.ProductId)
            .ToDictionary(group => group.Key, group => new Batch
            {
                ProductId = group.Key,
                LotNumber = $"HISTORY-{products.First(product => product.ProductId == group.Key).ProductCode}",
                ReceivedDate = receiptDate,
                ExpiryDate = today.AddYears(1),
                QuantityReceived = group.Sum(line => line.Quantity),
                UnitCost = decimal.Round(group.First().UnitPriceSnapshot * 0.65m, 2),
                Status = BatchStatuses.Depleted,
                CreatedAt = receiptTime
            });

        // Dedicated historical lots keep the existing live stock balances intact.
        db.Batches.AddRange(batches.Values);
        db.Sales.AddRange(sales);
        await db.SaveChangesAsync(ct);

        foreach (var batch in batches.Values)
        {
            db.StockMovements.Add(new StockMovement
            {
                BatchId = batch.BatchId,
                UserId = pharmacist.UserId,
                MovementType = StockMovementTypes.Receipt,
                QuantityDelta = batch.QuantityReceived,
                Reason = "Historical stock receipt",
                OccurredAt = receiptTime,
                SourceType = "seed",
                SourceId = batch.LotNumber
            });
        }

        foreach (var sale in sales)
        foreach (var line in sale.Lines)
        {
            var batch = batches[line.ProductId];
            db.SaleBatchAllocations.Add(new SaleBatchAllocation
            {
                SaleLineId = line.SaleLineId,
                BatchId = batch.BatchId,
                QuantityAllocated = line.Quantity,
                StockMovement = new StockMovement
                {
                    BatchId = batch.BatchId,
                    UserId = pharmacist.UserId,
                    MovementType = StockMovementTypes.Sale,
                    QuantityDelta = -line.Quantity,
                    Reason = $"Sale #{sale.SaleId}",
                    OccurredAt = sale.CreatedAt,
                    SourceType = "sale_line",
                    SourceId = $"{line.SaleLineId}:{batch.BatchId}"
                }
            });
        }

        db.AuditLogs.Add(new AuditLog
        {
            ActorUserId = pharmacist.UserId,
            Action = "system.seeded",
            TargetType = "system",
            TargetId = SeedId,
            Reason = $"Initialized {sales.Count} historical sales",
            OccurredAt = now
        });
        await db.SaveChangesAsync(ct);
    }
}
