using Microsoft.EntityFrameworkCore;
using Pharmacy.Application.Interfaces;
using Pharmacy.Domain.Entities;

namespace Pharmacy.Infrastructure.Persistence;

public sealed class PharmacyDbContext : DbContext, IPharmacyDbContext
{
    public PharmacyDbContext(DbContextOptions<PharmacyDbContext> options) : base(options) { }

    public DbSet<Role> Roles => Set<Role>();
    public DbSet<UserAccount> UserAccounts => Set<UserAccount>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<IdempotencyRecord> IdempotencyRecords => Set<IdempotencyRecord>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductAlias> ProductAliases => Set<ProductAlias>();
    public DbSet<Supplier> Suppliers => Set<Supplier>();
    public DbSet<Batch> Batches => Set<Batch>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();
    public DbSet<PurchaseOrder> PurchaseOrders => Set<PurchaseOrder>();
    public DbSet<PurchaseOrderLine> PurchaseOrderLines => Set<PurchaseOrderLine>();
    public DbSet<GoodsReceipt> GoodsReceipts => Set<GoodsReceipt>();
    public DbSet<GoodsReceiptLine> GoodsReceiptLines => Set<GoodsReceiptLine>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Sale> Sales => Set<Sale>();
    public DbSet<SaleLine> SaleLines => Set<SaleLine>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<SaleBatchAllocation> SaleBatchAllocations => Set<SaleBatchAllocation>();
    public DbSet<CustomerReturn> CustomerReturns => Set<CustomerReturn>();
    public DbSet<CustomerReturnLine> CustomerReturnLines => Set<CustomerReturnLine>();
    public DbSet<SupplierReturn> SupplierReturns => Set<SupplierReturn>();
    public DbSet<SupplierReturnLine> SupplierReturnLines => Set<SupplierReturnLine>();
    public DbSet<Patient> Patients => Set<Patient>();
    public DbSet<Prescriber> Prescribers => Set<Prescriber>();
    public DbSet<Prescription> Prescriptions => Set<Prescription>();
    public DbSet<PrescriptionLine> PrescriptionLines => Set<PrescriptionLine>();
    public DbSet<Dispense> Dispenses => Set<Dispense>();
    public DbSet<DispenseLine> DispenseLines => Set<DispenseLine>();
    public DbSet<DispenseBatchAllocation> DispenseBatchAllocations => Set<DispenseBatchAllocation>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Role>(e =>
        {
            e.ToTable("role", t => t.HasCheckConstraint("CK_role_name", "role_name IN ('Admin','Pharmacist','Inventory')"));
            e.HasKey(x => x.RoleId);
            e.Property(x => x.RoleId).HasColumnName("role_id").UseIdentityColumn();
            e.Property(x => x.RoleName).HasColumnName("role_name").HasMaxLength(30).IsRequired();
            e.HasIndex(x => x.RoleName).IsUnique();
        });

        b.Entity<UserAccount>(e =>
        {
            e.ToTable("user_account");
            e.HasKey(x => x.UserId);
            e.Property(x => x.UserId).HasColumnName("user_id").UseIdentityColumn();
            e.Property(x => x.RoleId).HasColumnName("role_id");
            e.Property(x => x.Username).HasColumnName("username").HasMaxLength(100).IsRequired();
            e.Property(x => x.PasswordHash).HasColumnName("password_hash").HasMaxLength(500).IsRequired();
            e.Property(x => x.FullName).HasColumnName("full_name").HasMaxLength(200).IsRequired();
            e.Property(x => x.Email).HasColumnName("email").HasMaxLength(255);
            e.Property(x => x.IsActive).HasColumnName("is_active").HasDefaultValue(true);
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at").HasColumnType("datetime2");
            e.HasIndex(x => x.Username).IsUnique();
            e.HasOne(x => x.Role).WithMany(r => r.Users).HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<AuditLog>(e =>
        {
            e.ToTable("audit_log");
            e.HasKey(x => x.AuditId);
            e.Property(x => x.AuditId).HasColumnName("audit_id").UseIdentityColumn();
            e.Property(x => x.ActorUserId).HasColumnName("actor_user_id");
            e.Property(x => x.Action).HasColumnName("action").HasMaxLength(100).IsRequired();
            e.Property(x => x.TargetType).HasColumnName("target_type").HasMaxLength(60).IsRequired();
            e.Property(x => x.TargetId).HasColumnName("target_id").HasMaxLength(100).IsRequired();
            e.Property(x => x.Reason).HasColumnName("reason").HasMaxLength(500);
            e.Property(x => x.OccurredAt).HasColumnName("occurred_at").HasColumnType("datetime2");
            e.Property(x => x.Details).HasColumnName("details");
            e.HasIndex(x => new { x.ActorUserId, x.OccurredAt });
            e.HasIndex(x => new { x.TargetType, x.TargetId });
            e.HasOne(x => x.ActorUser).WithMany().HasForeignKey(x => x.ActorUserId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<IdempotencyRecord>(e =>
        {
            e.ToTable("idempotency_record");
            e.HasKey(x => x.IdempotencyRecordId);
            e.Property(x => x.IdempotencyRecordId).HasColumnName("idempotency_record_id").UseIdentityColumn();
            e.Property(x => x.IdempotencyKey).HasColumnName("idempotency_key").HasMaxLength(128).IsRequired();
            e.Property(x => x.Operation).HasColumnName("operation").HasMaxLength(80).IsRequired();
            e.Property(x => x.RequestHash).HasColumnName("request_hash").HasMaxLength(128).IsRequired();
            e.Property(x => x.ResponseStatusCode).HasColumnName("response_status_code");
            e.Property(x => x.ResponseBody).HasColumnName("response_body").IsRequired();
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2");
            e.HasIndex(x => new { x.IdempotencyKey, x.Operation }).IsUnique();
        });

        b.Entity<Product>(e =>
        {
            e.ToTable("product", t =>
            {
                t.HasCheckConstraint("CK_product_category", "category IN ('medicine','medical_supply','personal_care')");
                t.HasCheckConstraint("CK_product_rx_class", "prescription_class IN ('prescription_only','OTC','not_applicable')");
                t.HasCheckConstraint("CK_product_uom", "unit_of_measure IN ('pack','piece','mL','g')");
                t.HasCheckConstraint("CK_product_price", "sale_price >= 0");
                t.HasCheckConstraint("CK_product_currency", "currency_code = 'EGP'");
            });
            e.HasKey(x => x.ProductId);
            e.Property(x => x.ProductId).HasColumnName("product_id").UseIdentityColumn();
            e.Property(x => x.ProductCode).HasColumnName("product_code").HasMaxLength(60).IsRequired();
            e.Property(x => x.Barcode).HasColumnName("barcode").HasMaxLength(64);
            e.Property(x => x.BrandName).HasColumnName("brand_name").HasMaxLength(200).IsRequired();
            e.Property(x => x.GenericName).HasColumnName("generic_name").HasMaxLength(200);
            e.Property(x => x.Strength).HasColumnName("strength").HasMaxLength(80);
            e.Property(x => x.DosageForm).HasColumnName("dosage_form").HasMaxLength(80);
            e.Property(x => x.PackSize).HasColumnName("pack_size").HasMaxLength(100);
            e.Property(x => x.UnitOfMeasure).HasColumnName("unit_of_measure").HasMaxLength(20).IsRequired();
            e.Property(x => x.Manufacturer).HasColumnName("manufacturer").HasMaxLength(200);
            e.Property(x => x.Category).HasColumnName("category").HasMaxLength(40).IsRequired();
            e.Property(x => x.PrescriptionClass).HasColumnName("prescription_class").HasMaxLength(30).IsRequired();
            e.Property(x => x.SalePrice).HasColumnName("sale_price").HasPrecision(12, 2);
            e.Property(x => x.CurrencyCode).HasColumnName("currency_code").HasColumnType("char(3)").IsRequired();
            e.Property(x => x.IsActive).HasColumnName("is_active").HasDefaultValue(true);
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2");
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at").HasColumnType("datetime2");
            e.HasIndex(x => x.ProductCode).IsUnique();
            e.HasIndex(x => x.Barcode).IsUnique().HasFilter("[barcode] IS NOT NULL");
            e.HasIndex(x => x.BrandName);
        });

        b.Entity<ProductAlias>(e =>
        {
            e.ToTable("product_alias");
            e.HasKey(x => x.AliasId);
            e.Property(x => x.AliasId).HasColumnName("alias_id").UseIdentityColumn();
            e.Property(x => x.ProductId).HasColumnName("product_id");
            e.Property(x => x.AliasText).HasColumnName("alias_text").HasMaxLength(200).IsRequired();
            e.Property(x => x.NormalizedAlias).HasColumnName("normalized_alias").HasMaxLength(200).IsRequired();
            e.HasIndex(x => new { x.ProductId, x.NormalizedAlias }).IsUnique();
            e.HasIndex(x => x.NormalizedAlias);
            e.HasOne(x => x.Product).WithMany(p => p.Aliases).HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Supplier>(e =>
        {
            e.ToTable("supplier");
            e.HasKey(x => x.SupplierId);
            e.Property(x => x.SupplierId).HasColumnName("supplier_id").UseIdentityColumn();
            e.Property(x => x.SupplierName).HasColumnName("supplier_name").HasMaxLength(200).IsRequired();
            e.Property(x => x.ContactName).HasColumnName("contact_name").HasMaxLength(150);
            e.Property(x => x.Phone).HasColumnName("phone").HasMaxLength(40);
            e.Property(x => x.Email).HasColumnName("email").HasMaxLength(255);
            e.Property(x => x.Address).HasColumnName("address").HasMaxLength(400);
            e.Property(x => x.IsActive).HasColumnName("is_active").HasDefaultValue(true);
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2");
        });

        b.Entity<Batch>(e =>
        {
            e.ToTable("batch", t =>
            {
                t.HasCheckConstraint("CK_batch_status", "status IN ('available','quarantined','recalled','expired','depleted')");
                t.HasCheckConstraint("CK_batch_qty_received", "quantity_received > 0");
                t.HasCheckConstraint("CK_batch_qty_available", "quantity_available >= 0");
                t.HasCheckConstraint("CK_batch_unit_cost", "unit_cost >= 0");
            });
            e.HasKey(x => x.BatchId);
            e.Property(x => x.BatchId).HasColumnName("batch_id").UseIdentityColumn();
            e.Property(x => x.ProductId).HasColumnName("product_id");
            e.Property(x => x.SupplierId).HasColumnName("supplier_id");
            e.Property(x => x.LotNumber).HasColumnName("lot_number").HasMaxLength(100).IsRequired();
            e.Property(x => x.ReceivedDate).HasColumnName("received_date");
            e.Property(x => x.ExpiryDate).HasColumnName("expiry_date");
            e.Property(x => x.QuantityReceived).HasColumnName("quantity_received").HasPrecision(12, 3);
            e.Property(x => x.QuantityAvailable).HasColumnName("quantity_available").HasPrecision(12, 3);
            e.Property(x => x.UnitCost).HasColumnName("unit_cost").HasPrecision(12, 2);
            e.Property(x => x.Status).HasColumnName("status").HasMaxLength(30).IsRequired();
            e.Property(x => x.ReleaseRequested).HasColumnName("release_requested");
            e.Property(x => x.ReleaseRequestReason).HasColumnName("release_request_reason").HasMaxLength(500);
            e.Property(x => x.ReleaseRequestedBy).HasColumnName("release_requested_by");
            e.Property(x => x.ReleaseRequestedAt).HasColumnName("release_requested_at").HasColumnType("datetime2");
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2");
            e.Property(x => x.RowVersion).HasColumnName("row_version").IsRowVersion();
            e.HasIndex(x => new { x.ProductId, x.SupplierId, x.LotNumber, x.ExpiryDate }).IsUnique();
            e.HasIndex(x => new { x.ProductId, x.Status, x.ExpiryDate });
            e.HasOne(x => x.Product).WithMany(p => p.Batches).HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Supplier).WithMany(s => s.Batches).HasForeignKey(x => x.SupplierId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<StockMovement>(e =>
        {
            e.ToTable("stock_movement", t =>
            {
                t.HasCheckConstraint("CK_stock_movement_type", "movement_type IN ('receipt','sale','dispense','customer_return','supplier_return','adjustment','wastage')");
                t.HasCheckConstraint("CK_stock_movement_nonzero", "quantity_delta <> 0");
            });
            e.HasKey(x => x.MovementId);
            e.Property(x => x.MovementId).HasColumnName("movement_id").UseIdentityColumn();
            e.Property(x => x.BatchId).HasColumnName("batch_id");
            e.Property(x => x.UserId).HasColumnName("user_id");
            e.Property(x => x.MovementType).HasColumnName("movement_type").HasMaxLength(30).IsRequired();
            e.Property(x => x.QuantityDelta).HasColumnName("quantity_delta").HasPrecision(12, 3);
            e.Property(x => x.Reason).HasColumnName("reason").HasMaxLength(500);
            e.Property(x => x.OccurredAt).HasColumnName("occurred_at").HasColumnType("datetime2");
            e.Property(x => x.SourceType).HasColumnName("source_type").HasMaxLength(40);
            e.Property(x => x.SourceId).HasColumnName("source_id").HasMaxLength(100);
            e.HasIndex(x => new { x.BatchId, x.OccurredAt });
            e.HasIndex(x => new { x.SourceType, x.SourceId }).IsUnique().HasFilter("[source_id] IS NOT NULL");
            e.HasOne(x => x.Batch).WithMany(bt => bt.StockMovements).HasForeignKey(x => x.BatchId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<PurchaseOrder>(e =>
        {
            e.ToTable("purchase_order");
            e.HasKey(x => x.PurchaseOrderId);
            e.Property(x => x.PurchaseOrderId).HasColumnName("purchase_order_id").UseIdentityColumn();
            e.Property(x => x.SupplierId).HasColumnName("supplier_id");
            e.Property(x => x.CreatedBy).HasColumnName("created_by");
            e.Property(x => x.OrderStatus).HasColumnName("order_status").HasMaxLength(30).IsRequired();
            e.Property(x => x.OrderedAt).HasColumnName("ordered_at").HasColumnType("datetime2");
            e.Property(x => x.ExpectedDeliveryDate).HasColumnName("expected_delivery_date");
            e.Property(x => x.Reference).HasColumnName("reference").HasMaxLength(100);
            e.Property(x => x.Notes).HasColumnName("notes").HasMaxLength(500);
            e.HasIndex(x => new { x.SupplierId, x.OrderStatus, x.OrderedAt });
            e.HasOne(x => x.Supplier).WithMany(s => s.PurchaseOrders).HasForeignKey(x => x.SupplierId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.CreatedByUser).WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<PurchaseOrderLine>(e =>
        {
            e.ToTable("purchase_order_line");
            e.HasKey(x => x.PurchaseOrderLineId);
            e.Property(x => x.PurchaseOrderLineId).HasColumnName("purchase_order_line_id").UseIdentityColumn();
            e.Property(x => x.PurchaseOrderId).HasColumnName("purchase_order_id");
            e.Property(x => x.ProductId).HasColumnName("product_id");
            e.Property(x => x.QuantityOrdered).HasColumnName("quantity_ordered").HasPrecision(12, 3);
            e.Property(x => x.ExpectedUnitCost).HasColumnName("expected_unit_cost").HasPrecision(12, 2);
            e.Property(x => x.LineStatus).HasColumnName("line_status").HasMaxLength(30).IsRequired();
            e.HasOne(x => x.PurchaseOrder).WithMany(po => po.Lines).HasForeignKey(x => x.PurchaseOrderId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<GoodsReceipt>(e =>
        {
            e.ToTable("goods_receipt");
            e.HasKey(x => x.GoodsReceiptId);
            e.Property(x => x.GoodsReceiptId).HasColumnName("goods_receipt_id").UseIdentityColumn();
            e.Property(x => x.PurchaseOrderId).HasColumnName("purchase_order_id");
            e.Property(x => x.ReceivedBy).HasColumnName("received_by");
            e.Property(x => x.SupplierDocumentReference).HasColumnName("supplier_document_reference").HasMaxLength(100);
            e.Property(x => x.ReceivedAt).HasColumnName("received_at").HasColumnType("datetime2");
            e.Property(x => x.Status).HasColumnName("status").HasMaxLength(30).IsRequired();
            e.HasIndex(x => new { x.PurchaseOrderId, x.ReceivedAt });
            e.HasOne(x => x.PurchaseOrder).WithMany(po => po.GoodsReceipts).HasForeignKey(x => x.PurchaseOrderId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.ReceivedByUser).WithMany().HasForeignKey(x => x.ReceivedBy).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<GoodsReceiptLine>(e =>
        {
            e.ToTable("goods_receipt_line");
            e.HasKey(x => x.GoodsReceiptLineId);
            e.Property(x => x.GoodsReceiptLineId).HasColumnName("goods_receipt_line_id").UseIdentityColumn();
            e.Property(x => x.GoodsReceiptId).HasColumnName("goods_receipt_id");
            e.Property(x => x.PurchaseOrderLineId).HasColumnName("purchase_order_line_id");
            e.Property(x => x.BatchId).HasColumnName("batch_id");
            e.Property(x => x.QuantityReceived).HasColumnName("quantity_received").HasPrecision(12, 3);
            e.Property(x => x.DiscrepancyReason).HasColumnName("discrepancy_reason").HasMaxLength(500);
            e.Property(x => x.StockMovementId).HasColumnName("stock_movement_id");
            e.HasIndex(x => x.StockMovementId).IsUnique();
            e.HasOne(x => x.GoodsReceipt).WithMany(r => r.Lines).HasForeignKey(x => x.GoodsReceiptId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.PurchaseOrderLine).WithMany(l => l.GoodsReceiptLines).HasForeignKey(x => x.PurchaseOrderLineId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Batch).WithMany().HasForeignKey(x => x.BatchId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.StockMovement).WithMany().HasForeignKey(x => x.StockMovementId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Customer>(e =>
        {
            e.ToTable("customer");
            e.HasKey(x => x.CustomerId);
            e.Property(x => x.CustomerId).HasColumnName("customer_id").UseIdentityColumn();
            e.Property(x => x.DisplayName).HasColumnName("display_name").HasMaxLength(200);
            e.Property(x => x.Phone).HasColumnName("phone").HasMaxLength(40);
            e.Property(x => x.Email).HasColumnName("email").HasMaxLength(255);
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2");
        });

        b.Entity<Sale>(e =>
        {
            e.ToTable("sale");
            e.HasKey(x => x.SaleId);
            e.Property(x => x.SaleId).HasColumnName("sale_id").UseIdentityColumn();
            e.Property(x => x.ProcessedBy).HasColumnName("processed_by");
            e.Property(x => x.SaleStatus).HasColumnName("sale_status").HasMaxLength(30).IsRequired();
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2");
            e.Property(x => x.Subtotal).HasColumnName("subtotal").HasPrecision(12, 2);
            e.Property(x => x.GrandTotal).HasColumnName("grand_total").HasPrecision(12, 2);
            e.Property(x => x.CurrencyCode).HasColumnName("currency_code").HasColumnType("char(3)").IsRequired();
            e.Property(x => x.CustomerId).HasColumnName("customer_id");
            e.HasIndex(x => new { x.CreatedAt, x.SaleStatus });
            e.HasOne(x => x.ProcessedByUser).WithMany().HasForeignKey(x => x.ProcessedBy).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Customer).WithMany().HasForeignKey(x => x.CustomerId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<SaleLine>(e =>
        {
            e.ToTable("sale_line");
            e.HasKey(x => x.SaleLineId);
            e.Property(x => x.SaleLineId).HasColumnName("sale_line_id").UseIdentityColumn();
            e.Property(x => x.SaleId).HasColumnName("sale_id");
            e.Property(x => x.ProductId).HasColumnName("product_id");
            e.Property(x => x.Quantity).HasColumnName("quantity").HasPrecision(12, 3);
            e.Property(x => x.UnitPriceSnapshot).HasColumnName("unit_price_snapshot").HasPrecision(12, 2);
            e.Property(x => x.LineTotal).HasColumnName("line_total").HasPrecision(12, 2);
            e.Property(x => x.DescriptionSnapshot).HasColumnName("description_snapshot").HasMaxLength(350).IsRequired();
            e.HasIndex(x => x.ProductId);
            e.HasOne(x => x.Sale).WithMany(s => s.Lines).HasForeignKey(x => x.SaleId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Payment>(e =>
        {
            e.ToTable("payment");
            e.HasKey(x => x.PaymentId);
            e.Property(x => x.PaymentId).HasColumnName("payment_id").UseIdentityColumn();
            e.Property(x => x.SaleId).HasColumnName("sale_id");
            e.Property(x => x.PaymentMethod).HasColumnName("payment_method").HasMaxLength(10).IsRequired();
            e.Property(x => x.Amount).HasColumnName("amount").HasPrecision(12, 2);
            e.Property(x => x.PaymentStatus).HasColumnName("payment_status").HasMaxLength(30).IsRequired();
            e.Property(x => x.RecordedAt).HasColumnName("recorded_at").HasColumnType("datetime2");
            e.Property(x => x.Reference).HasColumnName("reference").HasMaxLength(100);
            e.HasIndex(x => x.SaleId).IsUnique();
            e.HasOne(x => x.Sale).WithOne(s => s.Payment).HasForeignKey<Payment>(x => x.SaleId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<SaleBatchAllocation>(e =>
        {
            e.ToTable("sale_batch_allocation");
            e.HasKey(x => x.SaleBatchAllocationId);
            e.Property(x => x.SaleBatchAllocationId).HasColumnName("sale_batch_allocation_id").UseIdentityColumn();
            e.Property(x => x.SaleLineId).HasColumnName("sale_line_id");
            e.Property(x => x.BatchId).HasColumnName("batch_id");
            e.Property(x => x.QuantityAllocated).HasColumnName("quantity_allocated").HasPrecision(12, 3);
            e.Property(x => x.StockMovementId).HasColumnName("stock_movement_id");
            e.HasIndex(x => x.StockMovementId).IsUnique();
            e.HasOne(x => x.SaleLine).WithMany(l => l.Allocations).HasForeignKey(x => x.SaleLineId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Batch).WithMany().HasForeignKey(x => x.BatchId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.StockMovement).WithMany().HasForeignKey(x => x.StockMovementId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<CustomerReturn>(e =>
        {
            e.ToTable("customer_return");
            e.HasKey(x => x.CustomerReturnId);
            e.Property(x => x.CustomerReturnId).HasColumnName("customer_return_id").UseIdentityColumn();
            e.Property(x => x.SaleId).HasColumnName("sale_id");
            e.Property(x => x.ProcessedBy).HasColumnName("processed_by");
            e.Property(x => x.Reason).HasColumnName("reason").HasMaxLength(500).IsRequired();
            e.Property(x => x.ReturnStatus).HasColumnName("return_status").HasMaxLength(30).IsRequired();
            e.Property(x => x.ProcessedAt).HasColumnName("processed_at").HasColumnType("datetime2");
            e.HasOne(x => x.Sale).WithMany(s => s.CustomerReturns).HasForeignKey(x => x.SaleId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.ProcessedByUser).WithMany().HasForeignKey(x => x.ProcessedBy).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<CustomerReturnLine>(e =>
        {
            e.ToTable("customer_return_line");
            e.HasKey(x => x.CustomerReturnLineId);
            e.Property(x => x.CustomerReturnLineId).HasColumnName("customer_return_line_id").UseIdentityColumn();
            e.Property(x => x.CustomerReturnId).HasColumnName("customer_return_id");
            e.Property(x => x.SaleLineId).HasColumnName("sale_line_id");
            e.Property(x => x.QuantityReturned).HasColumnName("quantity_returned").HasPrecision(12, 3);
            e.Property(x => x.RefundAmount).HasColumnName("refund_amount").HasPrecision(12, 2);
            e.Property(x => x.StockDisposition).HasColumnName("stock_disposition").HasMaxLength(30).IsRequired();
            e.Property(x => x.BatchId).HasColumnName("batch_id");
            e.Property(x => x.StockMovementId).HasColumnName("stock_movement_id");
            e.HasOne(x => x.CustomerReturn).WithMany(r => r.Lines).HasForeignKey(x => x.CustomerReturnId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.SaleLine).WithMany(l => l.ReturnLines).HasForeignKey(x => x.SaleLineId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Batch).WithMany().HasForeignKey(x => x.BatchId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.StockMovement).WithMany().HasForeignKey(x => x.StockMovementId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<SupplierReturn>(e =>
        {
            e.ToTable("supplier_return");
            e.HasKey(x => x.SupplierReturnId);
            e.Property(x => x.SupplierReturnId).HasColumnName("supplier_return_id").UseIdentityColumn();
            e.Property(x => x.SupplierId).HasColumnName("supplier_id");
            e.Property(x => x.ProcessedBy).HasColumnName("processed_by");
            e.Property(x => x.Reason).HasColumnName("reason").HasMaxLength(500).IsRequired();
            e.Property(x => x.ReturnStatus).HasColumnName("return_status").HasMaxLength(30).IsRequired();
            e.Property(x => x.ProcessedAt).HasColumnName("processed_at").HasColumnType("datetime2");
            e.HasOne(x => x.Supplier).WithMany().HasForeignKey(x => x.SupplierId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.ProcessedByUser).WithMany().HasForeignKey(x => x.ProcessedBy).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<SupplierReturnLine>(e =>
        {
            e.ToTable("supplier_return_line");
            e.HasKey(x => x.SupplierReturnLineId);
            e.Property(x => x.SupplierReturnLineId).HasColumnName("supplier_return_line_id").UseIdentityColumn();
            e.Property(x => x.SupplierReturnId).HasColumnName("supplier_return_id");
            e.Property(x => x.BatchId).HasColumnName("batch_id");
            e.Property(x => x.QuantityReturned).HasColumnName("quantity_returned").HasPrecision(12, 3);
            e.Property(x => x.StockMovementId).HasColumnName("stock_movement_id");
            e.HasIndex(x => x.StockMovementId).IsUnique();
            e.HasOne(x => x.SupplierReturn).WithMany(r => r.Lines).HasForeignKey(x => x.SupplierReturnId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Batch).WithMany().HasForeignKey(x => x.BatchId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.StockMovement).WithMany().HasForeignKey(x => x.StockMovementId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Patient>(e =>
        {
            e.ToTable("patient");
            e.HasKey(x => x.PatientId);
            e.Property(x => x.PatientId).HasColumnName("patient_id").UseIdentityColumn();
            e.Property(x => x.DisplayName).HasColumnName("display_name").HasMaxLength(200).IsRequired();
            e.Property(x => x.DateOfBirth).HasColumnName("date_of_birth");
            e.Property(x => x.GuardianPatientId).HasColumnName("guardian_patient_id");
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2");
            e.Property(x => x.IsActive).HasColumnName("is_active").HasDefaultValue(true);
            e.HasOne(x => x.GuardianPatient).WithMany().HasForeignKey(x => x.GuardianPatientId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Prescriber>(e =>
        {
            e.ToTable("prescriber");
            e.HasKey(x => x.PrescriberId);
            e.Property(x => x.PrescriberId).HasColumnName("prescriber_id").UseIdentityColumn();
            e.Property(x => x.DisplayName).HasColumnName("display_name").HasMaxLength(200).IsRequired();
            e.Property(x => x.ProfessionalReference).HasColumnName("professional_reference").HasMaxLength(100);
            e.Property(x => x.ContactDetails).HasColumnName("contact_details").HasMaxLength(255);
        });

        b.Entity<Prescription>(e =>
        {
            e.ToTable("prescription");
            e.HasKey(x => x.PrescriptionId);
            e.Property(x => x.PrescriptionId).HasColumnName("prescription_id").UseIdentityColumn();
            e.Property(x => x.PatientId).HasColumnName("patient_id");
            e.Property(x => x.PrescriberId).HasColumnName("prescriber_id");
            e.Property(x => x.CreatedBy).HasColumnName("created_by");
            e.Property(x => x.ReviewedBy).HasColumnName("reviewed_by");
            e.Property(x => x.IssueDate).HasColumnName("issue_date");
            e.Property(x => x.Source).HasColumnName("source").HasMaxLength(30).IsRequired();
            e.Property(x => x.PrescriptionStatus).HasColumnName("prescription_status").HasMaxLength(30).IsRequired();
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2");
            e.Property(x => x.ReviewedAt).HasColumnName("reviewed_at").HasColumnType("datetime2");
            e.Property(x => x.ReviewNote).HasColumnName("review_note").HasMaxLength(500);
            e.HasIndex(x => new { x.PatientId, x.PrescriptionStatus, x.CreatedAt });
            e.HasOne(x => x.Patient).WithMany().HasForeignKey(x => x.PatientId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Prescriber).WithMany().HasForeignKey(x => x.PrescriberId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.CreatedByUser).WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.ReviewedByUser).WithMany().HasForeignKey(x => x.ReviewedBy).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<PrescriptionLine>(e =>
        {
            e.ToTable("prescription_line");
            e.HasKey(x => x.PrescriptionLineId);
            e.Property(x => x.PrescriptionLineId).HasColumnName("prescription_line_id").UseIdentityColumn();
            e.Property(x => x.PrescriptionId).HasColumnName("prescription_id");
            e.Property(x => x.ProductId).HasColumnName("product_id");
            e.Property(x => x.PrescribedItemText).HasColumnName("prescribed_item_text").HasMaxLength(300).IsRequired();
            e.Property(x => x.DirectionsText).HasColumnName("directions_text").HasMaxLength(500).IsRequired();
            e.Property(x => x.QuantityPrescribed).HasColumnName("quantity_prescribed").HasPrecision(12, 3);
            e.Property(x => x.LineStatus).HasColumnName("line_status").HasMaxLength(30).IsRequired();
            e.HasIndex(x => x.PrescriptionId);
            e.HasOne(x => x.Prescription).WithMany(p => p.Lines).HasForeignKey(x => x.PrescriptionId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<Dispense>(e =>
        {
            e.ToTable("dispense");
            e.HasKey(x => x.DispenseId);
            e.Property(x => x.DispenseId).HasColumnName("dispense_id").UseIdentityColumn();
            e.Property(x => x.PrescriptionId).HasColumnName("prescription_id");
            e.Property(x => x.DispensedBy).HasColumnName("dispensed_by");
            e.Property(x => x.DispenseStatus).HasColumnName("dispense_status").HasMaxLength(30).IsRequired();
            e.Property(x => x.DispensedAt).HasColumnName("dispensed_at").HasColumnType("datetime2");
            e.Property(x => x.Notes).HasColumnName("notes").HasMaxLength(500);
            e.HasOne(x => x.Prescription).WithMany(p => p.Dispenses).HasForeignKey(x => x.PrescriptionId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.DispensedByUser).WithMany().HasForeignKey(x => x.DispensedBy).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<DispenseLine>(e =>
        {
            e.ToTable("dispense_line");
            e.HasKey(x => x.DispenseLineId);
            e.Property(x => x.DispenseLineId).HasColumnName("dispense_line_id").UseIdentityColumn();
            e.Property(x => x.DispenseId).HasColumnName("dispense_id");
            e.Property(x => x.PrescriptionLineId).HasColumnName("prescription_line_id");
            e.Property(x => x.ProductId).HasColumnName("product_id");
            e.Property(x => x.QuantityDispensed).HasColumnName("quantity_dispensed").HasPrecision(12, 3);
            e.Property(x => x.DescriptionSnapshot).HasColumnName("description_snapshot").HasMaxLength(350).IsRequired();
            e.HasOne(x => x.Dispense).WithMany(d => d.Lines).HasForeignKey(x => x.DispenseId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.PrescriptionLine).WithMany(l => l.DispenseLines).HasForeignKey(x => x.PrescriptionLineId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Product).WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        });

        b.Entity<DispenseBatchAllocation>(e =>
        {
            e.ToTable("dispense_batch_allocation");
            e.HasKey(x => x.DispenseAllocationId);
            e.Property(x => x.DispenseAllocationId).HasColumnName("dispense_allocation_id").UseIdentityColumn();
            e.Property(x => x.DispenseLineId).HasColumnName("dispense_line_id");
            e.Property(x => x.BatchId).HasColumnName("batch_id");
            e.Property(x => x.QuantityAllocated).HasColumnName("quantity_allocated").HasPrecision(12, 3);
            e.Property(x => x.StockMovementId).HasColumnName("stock_movement_id");
            e.HasIndex(x => x.StockMovementId).IsUnique();
            e.HasOne(x => x.DispenseLine).WithMany(l => l.Allocations).HasForeignKey(x => x.DispenseLineId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Batch).WithMany().HasForeignKey(x => x.BatchId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.StockMovement).WithMany().HasForeignKey(x => x.StockMovementId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
