using System.Reflection;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Pharmacy.Infrastructure.Persistence.Migrations;

[DbContext(typeof(PharmacyDbContext))]
[Migration("202612080001_InitialSchema")]
public sealed class InitialSchema : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        using var stream = typeof(InitialSchema).Assembly.GetManifestResourceStream(
            "Pharmacy.Infrastructure.Persistence.InitialSchema.sql")
            ?? throw new InvalidOperationException("Embedded initial schema script was not found.");
        using var reader = new StreamReader(stream);
        var schema = reader.ReadToEnd();
        migrationBuilder.Sql($"IF OBJECT_ID(N'dbo.role', N'U') IS NULL BEGIN {schema} END");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            DROP TABLE IF EXISTS dbo.dispense_batch_allocation;
            DROP TABLE IF EXISTS dbo.dispense_line;
            DROP TABLE IF EXISTS dbo.dispense;
            DROP TABLE IF EXISTS dbo.prescription_line;
            DROP TABLE IF EXISTS dbo.prescription;
            DROP TABLE IF EXISTS dbo.prescriber;
            DROP TABLE IF EXISTS dbo.patient;
            DROP TABLE IF EXISTS dbo.customer_return_line;
            DROP TABLE IF EXISTS dbo.customer_return;
            DROP TABLE IF EXISTS dbo.sale_batch_allocation;
            DROP TABLE IF EXISTS dbo.payment;
            DROP TABLE IF EXISTS dbo.sale_line;
            DROP TABLE IF EXISTS dbo.sale;
            DROP TABLE IF EXISTS dbo.goods_receipt_line;
            DROP TABLE IF EXISTS dbo.goods_receipt;
            DROP TABLE IF EXISTS dbo.purchase_order_line;
            DROP TABLE IF EXISTS dbo.purchase_order;
            DROP TABLE IF EXISTS dbo.supplier_return_line;
            DROP TABLE IF EXISTS dbo.supplier_return;
            DROP TABLE IF EXISTS dbo.stock_movement;
            DROP TABLE IF EXISTS dbo.batch;
            DROP TABLE IF EXISTS dbo.supplier;
            DROP TABLE IF EXISTS dbo.product_alias;
            DROP TABLE IF EXISTS dbo.product;
            DROP TABLE IF EXISTS dbo.customer;
            DROP TABLE IF EXISTS dbo.idempotency_record;
            DROP TABLE IF EXISTS dbo.audit_log;
            DROP TABLE IF EXISTS dbo.user_account;
            DROP TABLE IF EXISTS dbo.[role];
            """);
    }
}
