using Microsoft.EntityFrameworkCore;
using Pharmacy.Application.Interfaces;
using Pharmacy.Domain.Constants;
using Pharmacy.Domain.Entities;
using Pharmacy.Domain.Search;

namespace Pharmacy.Infrastructure.Persistence;

/// <summary>
/// Seeds strictly fictional demonstration data for both roles, products, aliases,
/// batches (available, near-expiry, expired, quarantined, recalled), suppliers, POs, and prescriptions.
/// </summary>
public static class DatabaseSeeder
{
    public static async Task SeedAsync(PharmacyDbContext db, IPasswordService passwords, CancellationToken ct = default)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (db.Database.IsSqlServer())
        {
            await db.Database.ExecuteSqlRawAsync("""
                DECLARE @result int;
                EXEC @result = sp_getapplock @Resource = N'Pharmacy.DemoSeed',
                    @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 60000;
                IF @result < 0 THROW 50000, 'Could not acquire the demo seed lock.', 1;
                """, ct);
        }

        if (!await db.Roles.AnyAsync(ct))
        {
            await SeedInitialDemoAsync(db, passwords, ct);
        }

        await DemoMedicineCatalog.SeedAsync(db, ct);
        await transaction.CommitAsync(ct);
    }

    private static async Task SeedInitialDemoAsync(PharmacyDbContext db, IPasswordService passwords, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var today = CairoClock.TodayInCairo();

        var adminRole = new Role { RoleName = RoleNames.Admin };
        var pharmRole = new Role { RoleName = RoleNames.Pharmacist };
        db.Roles.AddRange(adminRole, pharmRole);
        await db.SaveChangesAsync(ct);

        UserAccount MakeUser(string username, string fullName, Role role, string demoPwd)
        {
            var u = new UserAccount
            {
                Username = username,
                FullName = fullName,
                Email = $"{username}@fictional-pharmacy.local",
                RoleId = role.RoleId,
                IsActive = true,
                CreatedAt = now,
                UpdatedAt = now
            };
            u.PasswordHash = passwords.HashPassword(u, demoPwd);
            return u;
        }

        // Demo passwords are only for local fictional development/course grading; documented in README.md.
        var admin1 = MakeUser("demo.admin", "Nadia Mansour (Demo Admin)", adminRole, "AdminDemo#2026");
        var admin2 = MakeUser("demo.admin2", "Karim Hassan (Demo Admin 2)", adminRole, "AdminDemo#2026");
        var pharm = MakeUser("demo.pharmacist", "Salma El-Sayed (Demo Pharmacist)", pharmRole, "PharmDemo#2026");
        var inv = MakeUser("demo.inventory", "Omar Farid (Demo Pharmacist)", pharmRole, "InvDemo#2026");
        db.UserAccounts.AddRange(admin1, admin2, pharm, inv);
        await db.SaveChangesAsync(ct);

        var sup1 = new Supplier { SupplierName = "Nile Valley Pharma Distributors (Fictional)", ContactName = "Hany Adel", Phone = "+20-2-5550-1001", Email = "orders@nilevalley-demo.local", Address = "Cairo, Egypt", IsActive = true, CreatedAt = now };
        var sup2 = new Supplier { SupplierName = "Red Sea Medical Supplies (Fictional)", ContactName = "Mona Tarek", Phone = "+20-65-5550-2002", Email = "supply@redseamed-demo.local", Address = "Hurghada, Egypt", IsActive = true, CreatedAt = now };
        db.Suppliers.AddRange(sup1, sup2);
        await db.SaveChangesAsync(ct);

        Product MakeProduct(string code, string? barcode, string brand, string? generic, string? strength, string? form, string? pack, string uom, string cat, string rxClass, decimal price, params string[] aliases)
        {
            var p = new Product
            {
                ProductCode = code, Barcode = barcode, BrandName = brand, GenericName = generic,
                Strength = strength, DosageForm = form, PackSize = pack, UnitOfMeasure = uom,
                Manufacturer = "Fictional Pharma Labs", Category = cat, PrescriptionClass = rxClass,
                SalePrice = price, CurrencyCode = CurrencyCodes.Egp, IsActive = true, CreatedAt = now, UpdatedAt = now
            };
            foreach (var a in aliases)
            {
                p.Aliases.Add(new ProductAlias { AliasText = a, NormalizedAlias = KeyNormalizer.Normalize(a) });
            }
            return p;
        }

        var products = new[]
        {
            MakeProduct("MED-001", "6221000000011", "Panadol Extra", "Paracetamol / Caffeine", "500 mg", "tablet", "24 tablets", UnitsOfMeasure.Pack, ProductCategories.Medicine, PrescriptionClasses.Otc, 55.00m, "paracetamol 500", "acetaminophen 500 mg"),
            MakeProduct("MED-002", "6221000000028", "Panadol Advance", "Paracetamol", "500 mg", "tablet", "24 tablets", UnitsOfMeasure.Pack, ProductCategories.Medicine, PrescriptionClasses.Otc, 42.00m, "paracetamol 500"),
            MakeProduct("MED-003", "6221000000035", "Augmentin", "Amoxicillin / Clavulanate", "1 g", "tablet", "14 tablets", UnitsOfMeasure.Pack, ProductCategories.Medicine, PrescriptionClasses.PrescriptionOnly, 165.00m, "amoxicillin clavulanate 1g", "co-amoxiclav 1000 mg"),
            MakeProduct("MED-004", "6221000000042", "Brufen", "Ibuprofen", "400 mg", "tablet", "30 tablets", UnitsOfMeasure.Pack, ProductCategories.Medicine, PrescriptionClasses.Otc, 64.50m, "ibuprofen 400"),
            MakeProduct("MED-005", "6221000000059", "Controloc", "Pantoprazole", "40 mg", "tablet", "14 tablets", UnitsOfMeasure.Pack, ProductCategories.Medicine, PrescriptionClasses.PrescriptionOnly, 118.00m, "pantoprazole 40"),
            MakeProduct("SUP-001", "6222000000018", "Sterile Gauze Pads", null, "10x10 cm", "pad", "10 pads", UnitsOfMeasure.Pack, ProductCategories.MedicalSupply, PrescriptionClasses.NotApplicable, 28.00m, "gauze 10x10"),
            MakeProduct("SUP-002", "6222000000025", "Digital Thermometer", null, null, "device", "1 piece", UnitsOfMeasure.Piece, ProductCategories.MedicalSupply, PrescriptionClasses.NotApplicable, 145.00m, "thermometer"),
            MakeProduct("CAR-001", "6223000000015", "Gentle Hydrating Cleanser", null, "200 mL", "liquid", "200 mL bottle", UnitsOfMeasure.Piece, ProductCategories.PersonalCare, PrescriptionClasses.NotApplicable, 210.00m, "hydrating cleanser")
        };
        db.Products.AddRange(products);
        await db.SaveChangesAsync(ct);

        var batches = new[]
        {
            // FEFO demonstration: earlier expiry + later expiry for MED-001
            new Batch { ProductId = products[0].ProductId, SupplierId = sup1.SupplierId, LotNumber = "LOT-PN-27A", ReceivedDate = today.AddDays(-60), ExpiryDate = today.AddDays(40), QuantityReceived = 20m, QuantityAvailable = 12m, UnitCost = 36.00m, Status = BatchStatuses.Available, CreatedAt = now },
            new Batch { ProductId = products[0].ProductId, SupplierId = sup1.SupplierId, LotNumber = "LOT-PN-28B", ReceivedDate = today.AddDays(-15), ExpiryDate = today.AddDays(420), QuantityReceived = 50m, QuantityAvailable = 50m, UnitCost = 37.50m, Status = BatchStatuses.Available, CreatedAt = now },
            // Expired batch (blocked from sale)
            new Batch { ProductId = products[1].ProductId, SupplierId = sup1.SupplierId, LotNumber = "LOT-EXP-01", ReceivedDate = today.AddDays(-400), ExpiryDate = today.AddDays(-10), QuantityReceived = 15m, QuantityAvailable = 6m, UnitCost = 25.00m, Status = BatchStatuses.Expired, CreatedAt = now },
            new Batch { ProductId = products[1].ProductId, SupplierId = sup1.SupplierId, LotNumber = "LOT-PA-28C", ReceivedDate = today.AddDays(-20), ExpiryDate = today.AddDays(365), QuantityReceived = 40m, QuantityAvailable = 34m, UnitCost = 26.00m, Status = BatchStatuses.Available, CreatedAt = now },
            // Prescription medicine
            new Batch { ProductId = products[2].ProductId, SupplierId = sup1.SupplierId, LotNumber = "LOT-AUG-27D", ReceivedDate = today.AddDays(-30), ExpiryDate = today.AddDays(240), QuantityReceived = 25m, QuantityAvailable = 25m, UnitCost = 115.00m, Status = BatchStatuses.Available, CreatedAt = now },
            // Quarantined batch awaiting Admin release approval
            new Batch { ProductId = products[3].ProductId, SupplierId = sup1.SupplierId, LotNumber = "LOT-BRF-Q1", ReceivedDate = today.AddDays(-10), ExpiryDate = today.AddDays(300), QuantityReceived = 10m, QuantityAvailable = 10m, UnitCost = 41.00m, Status = BatchStatuses.Quarantined, ReleaseRequested = true, ReleaseRequestReason = "Temperature excursion check passed (fictional)", ReleaseRequestedBy = inv.UserId, ReleaseRequestedAt = now.AddHours(-2), CreatedAt = now },
            // Non-medicine batch without expiry date
            new Batch { ProductId = products[6].ProductId, SupplierId = sup2.SupplierId, LotNumber = "LOT-THM-01", ReceivedDate = today.AddDays(-25), ExpiryDate = null, QuantityReceived = 15m, QuantityAvailable = 15m, UnitCost = 95.00m, Status = BatchStatuses.Available, CreatedAt = now },
            new Batch { ProductId = products[7].ProductId, SupplierId = sup2.SupplierId, LotNumber = "LOT-CLN-28", ReceivedDate = today.AddDays(-14), ExpiryDate = today.AddDays(500), QuantityReceived = 12m, QuantityAvailable = 8m, UnitCost = 140.00m, Status = BatchStatuses.Available, CreatedAt = now }
        };
        db.Batches.AddRange(batches);
        await db.SaveChangesAsync(ct);

        foreach (var b in batches)
        {
            db.StockMovements.Add(new StockMovement
            {
                BatchId = b.BatchId, UserId = inv.UserId, MovementType = StockMovementTypes.Receipt,
                QuantityDelta = b.QuantityReceived, Reason = "Initial fictional demo seed receipt",
                OccurredAt = now, SourceType = "seed", SourceId = $"seed-batch-{b.BatchId}"
            });
        }

        var prescriber = new Prescriber { DisplayName = "Dr. Tarek Nabil (Fictional)", ProfessionalReference = "DEMO-REG-4021", ContactDetails = "clinic-demo@fictional.local" };
        var patient = new Patient { DisplayName = "Fictional Patient One", DateOfBirth = new DateOnly(1992, 5, 14), CreatedAt = now, IsActive = true };
        db.Prescribers.Add(prescriber);
        db.Patients.Add(patient);
        await db.SaveChangesAsync(ct);

        var rx = new Prescription
        {
            PatientId = patient.PatientId, PrescriberId = prescriber.PrescriberId, CreatedBy = pharm.UserId,
            IssueDate = today.AddDays(-1), Source = PrescriptionSources.Paper, PrescriptionStatus = PrescriptionStatuses.PendingReview,
            CreatedAt = now
        };
        rx.Lines.Add(new PrescriptionLine
        {
            ProductId = products[2].ProductId,
            PrescribedItemText = "Augmentin 1 g tablets (fictional)",
            DirectionsText = "As written on fictional demo prescription",
            QuantityPrescribed = 2m,
            LineStatus = PrescriptionStatuses.PendingReview
        });
        db.Prescriptions.Add(rx);

        var po = new PurchaseOrder
        {
            SupplierId = sup1.SupplierId, CreatedBy = inv.UserId, OrderStatus = PurchaseOrderStatuses.Submitted,
            OrderedAt = now.AddDays(-2), ExpectedDeliveryDate = today.AddDays(5), Reference = "PO-DEMO-2026-001",
            Notes = "Fictional restock order"
        };
        po.Lines.Add(new PurchaseOrderLine { ProductId = products[4].ProductId, QuantityOrdered = 30m, ExpectedUnitCost = 82.00m, LineStatus = PurchaseOrderLineStatuses.Open });
        db.PurchaseOrders.Add(po);

        db.AuditLogs.Add(new AuditLog
        {
            ActorUserId = admin1.UserId, Action = "system.seeded", TargetType = "system", TargetId = "demo",
            Reason = "Initialized fictional demo dataset", OccurredAt = now
        });

        await db.SaveChangesAsync(ct);
    }
}
