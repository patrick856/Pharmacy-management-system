using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Pharmacy.Infrastructure.Persistence.Migrations;

[DbContext(typeof(PharmacyDbContext))]
[Migration("202612090001_CleanSeedDisplayLabels")]
public sealed class CleanSeedDisplayLabels : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            UPDATE u SET full_name = labels.name
            FROM dbo.user_account AS u
            JOIN (VALUES
                (N'demo.admin', N'Nadia Mansour (Demo Admin)', N'Nadia Mansour'),
                (N'demo.admin2', N'Karim Hassan (Demo Admin 2)', N'Karim Hassan'),
                (N'demo.pharmacist', N'Salma El-Sayed (Demo Pharmacist)', N'Salma El-Sayed'),
                (N'demo.inventory', N'Omar Farid (Demo Pharmacist)', N'Omar Farid'),
                (N'demo.inventory', N'Omar Farid (Demo Inventory)', N'Omar Farid')
            ) AS labels(username, old_name, name)
                ON u.username = labels.username AND u.full_name = labels.old_name;

            UPDATE dbo.product SET brand_name = generic_name
            WHERE product_code LIKE N'MED-DEMO-%' AND brand_name = generic_name + N' Demo';

            UPDATE dbo.product SET manufacturer = N'Pharma Labs'
            WHERE manufacturer = N'Fictional Pharma Labs'
                AND (product_code LIKE N'MED-DEMO-%'
                    OR product_code IN (N'MED-001', N'MED-002', N'MED-003', N'MED-004', N'MED-005', N'SUP-001', N'SUP-002', N'CAR-001'));

            UPDATE dbo.supplier SET supplier_name = N'Nile Valley Pharma Distributors'
            WHERE email = N'orders@nilevalley-demo.local' AND supplier_name = N'Nile Valley Pharma Distributors (Fictional)';
            UPDATE dbo.supplier SET supplier_name = N'Red Sea Medical Supplies'
            WHERE email = N'supply@redseamed-demo.local' AND supplier_name = N'Red Sea Medical Supplies (Fictional)';

            UPDATE dbo.prescriber SET display_name = N'Dr. Tarek Nabil'
            WHERE professional_reference = N'DEMO-REG-4021' AND display_name = N'Dr. Tarek Nabil (Fictional)';
            UPDATE p SET display_name = N'Patient One'
            FROM dbo.patient AS p
            WHERE p.display_name = N'Fictional Patient One'
                AND EXISTS (
                    SELECT 1 FROM dbo.prescription AS rx
                    JOIN dbo.prescriber AS prescriber ON prescriber.prescriber_id = rx.prescriber_id
                    WHERE rx.patient_id = p.patient_id AND prescriber.professional_reference = N'DEMO-REG-4021'
                );

            UPDATE dbo.prescription_line SET prescribed_item_text = N'Augmentin 1 g tablets'
            WHERE prescribed_item_text = N'Augmentin 1 g tablets (fictional)';
            UPDATE dbo.prescription_line SET directions_text = N''
            WHERE directions_text = N'As written on fictional demo prescription';

            UPDATE dbo.batch SET release_request_reason = N'Temperature excursion check passed'
            WHERE lot_number = N'LOT-BRF-Q1' AND release_request_reason = N'Temperature excursion check passed (fictional)';
            UPDATE dbo.purchase_order SET notes = N'Restock order'
            WHERE reference = N'PO-DEMO-2026-001' AND notes = N'Fictional restock order';
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Display names may have been edited since the upgrade. Leave them intact.
    }
}
