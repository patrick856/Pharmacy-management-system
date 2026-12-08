using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Pharmacy.Infrastructure.Persistence.Migrations;

[DbContext(typeof(PharmacyDbContext))]
[Migration("202612080002_MergeInventoryRole")]
public sealed class MergeInventoryRole : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            IF EXISTS (SELECT 1 FROM dbo.[role] WHERE role_name = 'Inventory')
            BEGIN
                IF NOT EXISTS (SELECT 1 FROM dbo.[role] WHERE role_name = 'Pharmacist')
                    INSERT INTO dbo.[role] (role_name) VALUES ('Pharmacist');

                UPDATE dbo.user_account
                SET role_id = (SELECT role_id FROM dbo.[role] WHERE role_name = 'Pharmacist'),
                    updated_at = SYSUTCDATETIME()
                WHERE role_id = (SELECT role_id FROM dbo.[role] WHERE role_name = 'Inventory');

                DELETE FROM dbo.[role] WHERE role_name = 'Inventory';
            END;
            ALTER TABLE dbo.[role] DROP CONSTRAINT CK_role_name;
            ALTER TABLE dbo.[role] ADD CONSTRAINT CK_role_name CHECK (role_name IN ('Admin', 'Pharmacist'));
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ALTER TABLE dbo.[role] DROP CONSTRAINT CK_role_name;
            ALTER TABLE dbo.[role] ADD CONSTRAINT CK_role_name CHECK (role_name IN ('Admin', 'Pharmacist', 'Inventory'));
            IF NOT EXISTS (SELECT 1 FROM dbo.[role] WHERE role_name = 'Inventory')
                INSERT INTO dbo.[role] (role_name) VALUES ('Inventory');
            """);
    }
}
