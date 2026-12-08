-- Pharmacy Management System — SQL Server 2025 Schema
-- Aligned with database_design.md and data_dictionary.md (snake_case, BIGINT IDENTITY, DECIMAL(12,2)/(12,3), DATETIME2 UTC)

CREATE TABLE dbo.[role] (
    role_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    role_name NVARCHAR(30) NOT NULL UNIQUE,
    CONSTRAINT CK_role_name CHECK (role_name IN ('Admin', 'Pharmacist', 'Inventory'))
);

CREATE TABLE dbo.user_account (
    user_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    role_id BIGINT NOT NULL REFERENCES dbo.[role](role_id),
    username NVARCHAR(100) NOT NULL UNIQUE,
    password_hash NVARCHAR(500) NOT NULL,
    full_name NVARCHAR(200) NOT NULL,
    email NVARCHAR(255) NULL,
    is_active BIT NOT NULL DEFAULT 1,
    created_at DATETIME2 NOT NULL,
    updated_at DATETIME2 NOT NULL
);

CREATE TABLE dbo.audit_log (
    audit_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    actor_user_id BIGINT NOT NULL REFERENCES dbo.user_account(user_id),
    action NVARCHAR(100) NOT NULL,
    target_type NVARCHAR(60) NOT NULL,
    target_id NVARCHAR(100) NOT NULL,
    reason NVARCHAR(500) NULL,
    occurred_at DATETIME2 NOT NULL,
    details NVARCHAR(MAX) NULL
);
CREATE INDEX IX_audit_log_actor_time ON dbo.audit_log (actor_user_id, occurred_at);
CREATE INDEX IX_audit_log_target ON dbo.audit_log (target_type, target_id);

CREATE TABLE dbo.idempotency_record (
    idempotency_record_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    idempotency_key NVARCHAR(128) NOT NULL,
    operation NVARCHAR(80) NOT NULL,
    request_hash NVARCHAR(128) NOT NULL,
    response_status_code INT NOT NULL,
    response_body NVARCHAR(MAX) NOT NULL,
    created_at DATETIME2 NOT NULL,
    CONSTRAINT UQ_idempotency_key_op UNIQUE (idempotency_key, operation)
);

CREATE TABLE dbo.product (
    product_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    product_code NVARCHAR(60) NOT NULL UNIQUE,
    barcode NVARCHAR(64) NULL,
    brand_name NVARCHAR(200) NOT NULL,
    generic_name NVARCHAR(200) NULL,
    strength NVARCHAR(80) NULL,
    dosage_form NVARCHAR(80) NULL,
    pack_size NVARCHAR(100) NULL,
    unit_of_measure NVARCHAR(20) NOT NULL,
    manufacturer NVARCHAR(200) NULL,
    category NVARCHAR(40) NOT NULL,
    prescription_class NVARCHAR(30) NOT NULL,
    sale_price DECIMAL(12,2) NOT NULL,
    currency_code CHAR(3) NOT NULL DEFAULT 'EGP',
    is_active BIT NOT NULL DEFAULT 1,
    created_at DATETIME2 NOT NULL,
    updated_at DATETIME2 NOT NULL,
    CONSTRAINT CK_product_category CHECK (category IN ('medicine', 'medical_supply', 'personal_care')),
    CONSTRAINT CK_product_rx_class CHECK (prescription_class IN ('prescription_only', 'OTC', 'not_applicable')),
    CONSTRAINT CK_product_uom CHECK (unit_of_measure IN ('pack', 'piece', 'mL', 'g')),
    CONSTRAINT CK_product_price CHECK (sale_price >= 0),
    CONSTRAINT CK_product_currency CHECK (currency_code = 'EGP')
);
CREATE UNIQUE INDEX UX_product_barcode ON dbo.product (barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IX_product_brand_name ON dbo.product (brand_name);

CREATE TABLE dbo.product_alias (
    alias_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    product_id BIGINT NOT NULL REFERENCES dbo.product(product_id) ON DELETE CASCADE,
    alias_text NVARCHAR(200) NOT NULL,
    normalized_alias NVARCHAR(200) NOT NULL,
    CONSTRAINT UQ_product_alias UNIQUE (product_id, normalized_alias)
);
CREATE INDEX IX_product_alias_norm ON dbo.product_alias (normalized_alias);

CREATE TABLE dbo.supplier (
    supplier_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    supplier_name NVARCHAR(200) NOT NULL,
    contact_name NVARCHAR(150) NULL,
    phone NVARCHAR(40) NULL,
    email NVARCHAR(255) NULL,
    address NVARCHAR(400) NULL,
    is_active BIT NOT NULL DEFAULT 1,
    created_at DATETIME2 NOT NULL
);

CREATE TABLE dbo.batch (
    batch_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    product_id BIGINT NOT NULL REFERENCES dbo.product(product_id),
    supplier_id BIGINT NULL REFERENCES dbo.supplier(supplier_id),
    lot_number NVARCHAR(100) NOT NULL,
    received_date DATE NOT NULL,
    expiry_date DATE NULL,
    quantity_received DECIMAL(12,3) NOT NULL,
    quantity_available DECIMAL(12,3) NOT NULL,
    unit_cost DECIMAL(12,2) NOT NULL,
    status NVARCHAR(30) NOT NULL,
    release_requested BIT NOT NULL DEFAULT 0,
    release_request_reason NVARCHAR(500) NULL,
    release_requested_by BIGINT NULL,
    release_requested_at DATETIME2 NULL,
    created_at DATETIME2 NOT NULL,
    row_version ROWVERSION NOT NULL,
    CONSTRAINT CK_batch_status CHECK (status IN ('available', 'quarantined', 'recalled', 'expired', 'depleted')),
    CONSTRAINT CK_batch_qty_received CHECK (quantity_received > 0),
    CONSTRAINT CK_batch_qty_available CHECK (quantity_available >= 0),
    CONSTRAINT CK_batch_unit_cost CHECK (unit_cost >= 0),
    CONSTRAINT UQ_batch_identity UNIQUE (product_id, supplier_id, lot_number, expiry_date)
);
CREATE INDEX IX_batch_fefo ON dbo.batch (product_id, status, expiry_date);

CREATE TABLE dbo.stock_movement (
    movement_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    batch_id BIGINT NOT NULL REFERENCES dbo.batch(batch_id),
    user_id BIGINT NOT NULL REFERENCES dbo.user_account(user_id),
    movement_type NVARCHAR(30) NOT NULL,
    quantity_delta DECIMAL(12,3) NOT NULL,
    reason NVARCHAR(500) NULL,
    occurred_at DATETIME2 NOT NULL,
    source_type NVARCHAR(40) NULL,
    source_id NVARCHAR(100) NULL,
    CONSTRAINT CK_stock_movement_type CHECK (movement_type IN ('receipt','sale','dispense','customer_return','supplier_return','adjustment','wastage')),
    CONSTRAINT CK_stock_movement_nonzero CHECK (quantity_delta <> 0)
);
CREATE INDEX IX_stock_movement_batch_time ON dbo.stock_movement (batch_id, occurred_at);
CREATE UNIQUE INDEX UX_stock_movement_source ON dbo.stock_movement (source_type, source_id) WHERE source_id IS NOT NULL;

CREATE TABLE dbo.purchase_order (
    purchase_order_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    supplier_id BIGINT NOT NULL REFERENCES dbo.supplier(supplier_id),
    created_by BIGINT NOT NULL REFERENCES dbo.user_account(user_id),
    order_status NVARCHAR(30) NOT NULL,
    ordered_at DATETIME2 NOT NULL,
    expected_delivery_date DATE NULL,
    reference NVARCHAR(100) NULL,
    notes NVARCHAR(500) NULL
);

CREATE TABLE dbo.purchase_order_line (
    purchase_order_line_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    purchase_order_id BIGINT NOT NULL REFERENCES dbo.purchase_order(purchase_order_id) ON DELETE CASCADE,
    product_id BIGINT NOT NULL REFERENCES dbo.product(product_id),
    quantity_ordered DECIMAL(12,3) NOT NULL,
    expected_unit_cost DECIMAL(12,2) NOT NULL,
    line_status NVARCHAR(30) NOT NULL
);

CREATE TABLE dbo.goods_receipt (
    goods_receipt_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    purchase_order_id BIGINT NOT NULL REFERENCES dbo.purchase_order(purchase_order_id),
    received_by BIGINT NOT NULL REFERENCES dbo.user_account(user_id),
    supplier_document_reference NVARCHAR(100) NULL,
    received_at DATETIME2 NOT NULL,
    status NVARCHAR(30) NOT NULL
);

CREATE TABLE dbo.goods_receipt_line (
    goods_receipt_line_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    goods_receipt_id BIGINT NOT NULL REFERENCES dbo.goods_receipt(goods_receipt_id) ON DELETE CASCADE,
    purchase_order_line_id BIGINT NOT NULL REFERENCES dbo.purchase_order_line(purchase_order_line_id),
    batch_id BIGINT NOT NULL REFERENCES dbo.batch(batch_id),
    quantity_received DECIMAL(12,3) NOT NULL,
    discrepancy_reason NVARCHAR(500) NULL,
    stock_movement_id BIGINT NOT NULL UNIQUE REFERENCES dbo.stock_movement(movement_id)
);

CREATE TABLE dbo.customer (
    customer_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    display_name NVARCHAR(200) NULL,
    phone NVARCHAR(40) NULL,
    email NVARCHAR(255) NULL,
    created_at DATETIME2 NOT NULL
);

CREATE TABLE dbo.sale (
    sale_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    processed_by BIGINT NOT NULL REFERENCES dbo.user_account(user_id),
    sale_status NVARCHAR(30) NOT NULL,
    created_at DATETIME2 NOT NULL,
    subtotal DECIMAL(12,2) NOT NULL,
    grand_total DECIMAL(12,2) NOT NULL,
    currency_code CHAR(3) NOT NULL DEFAULT 'EGP',
    customer_id BIGINT NULL REFERENCES dbo.customer(customer_id)
);

CREATE TABLE dbo.sale_line (
    sale_line_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    sale_id BIGINT NOT NULL REFERENCES dbo.sale(sale_id) ON DELETE CASCADE,
    product_id BIGINT NOT NULL REFERENCES dbo.product(product_id),
    quantity DECIMAL(12,3) NOT NULL,
    unit_price_snapshot DECIMAL(12,2) NOT NULL,
    line_total DECIMAL(12,2) NOT NULL,
    description_snapshot NVARCHAR(350) NOT NULL
);

CREATE TABLE dbo.payment (
    payment_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    sale_id BIGINT NOT NULL UNIQUE REFERENCES dbo.sale(sale_id) ON DELETE CASCADE,
    payment_method NVARCHAR(10) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    payment_status NVARCHAR(30) NOT NULL,
    recorded_at DATETIME2 NOT NULL,
    reference NVARCHAR(100) NULL,
    CONSTRAINT CK_payment_method CHECK (payment_method IN ('cash', 'card'))
);

CREATE TABLE dbo.sale_batch_allocation (
    sale_batch_allocation_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    sale_line_id BIGINT NOT NULL REFERENCES dbo.sale_line(sale_line_id) ON DELETE CASCADE,
    batch_id BIGINT NOT NULL REFERENCES dbo.batch(batch_id),
    quantity_allocated DECIMAL(12,3) NOT NULL,
    stock_movement_id BIGINT NOT NULL UNIQUE REFERENCES dbo.stock_movement(movement_id)
);

CREATE TABLE dbo.customer_return (
    customer_return_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    sale_id BIGINT NOT NULL REFERENCES dbo.sale(sale_id),
    processed_by BIGINT NOT NULL REFERENCES dbo.user_account(user_id),
    reason NVARCHAR(500) NOT NULL,
    return_status NVARCHAR(30) NOT NULL,
    processed_at DATETIME2 NOT NULL
);

CREATE TABLE dbo.customer_return_line (
    customer_return_line_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    customer_return_id BIGINT NOT NULL REFERENCES dbo.customer_return(customer_return_id) ON DELETE CASCADE,
    sale_line_id BIGINT NOT NULL REFERENCES dbo.sale_line(sale_line_id),
    quantity_returned DECIMAL(12,3) NOT NULL,
    refund_amount DECIMAL(12,2) NOT NULL,
    stock_disposition NVARCHAR(30) NOT NULL,
    batch_id BIGINT NULL REFERENCES dbo.batch(batch_id),
    stock_movement_id BIGINT NULL REFERENCES dbo.stock_movement(movement_id)
);

CREATE TABLE dbo.supplier_return (
    supplier_return_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    supplier_id BIGINT NOT NULL REFERENCES dbo.supplier(supplier_id),
    processed_by BIGINT NOT NULL REFERENCES dbo.user_account(user_id),
    reason NVARCHAR(500) NOT NULL,
    return_status NVARCHAR(30) NOT NULL,
    processed_at DATETIME2 NOT NULL
);

CREATE TABLE dbo.supplier_return_line (
    supplier_return_line_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    supplier_return_id BIGINT NOT NULL REFERENCES dbo.supplier_return(supplier_return_id) ON DELETE CASCADE,
    batch_id BIGINT NOT NULL REFERENCES dbo.batch(batch_id),
    quantity_returned DECIMAL(12,3) NOT NULL,
    stock_movement_id BIGINT NOT NULL UNIQUE REFERENCES dbo.stock_movement(movement_id)
);

CREATE TABLE dbo.patient (
    patient_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    display_name NVARCHAR(200) NOT NULL,
    date_of_birth DATE NULL,
    guardian_patient_id BIGINT NULL REFERENCES dbo.patient(patient_id),
    created_at DATETIME2 NOT NULL,
    is_active BIT NOT NULL DEFAULT 1
);

CREATE TABLE dbo.prescriber (
    prescriber_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    display_name NVARCHAR(200) NOT NULL,
    professional_reference NVARCHAR(100) NULL,
    contact_details NVARCHAR(255) NULL
);

CREATE TABLE dbo.prescription (
    prescription_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    patient_id BIGINT NOT NULL REFERENCES dbo.patient(patient_id),
    prescriber_id BIGINT NULL REFERENCES dbo.prescriber(prescriber_id),
    created_by BIGINT NOT NULL REFERENCES dbo.user_account(user_id),
    reviewed_by BIGINT NULL REFERENCES dbo.user_account(user_id),
    issue_date DATE NULL,
    source NVARCHAR(30) NOT NULL,
    prescription_status NVARCHAR(30) NOT NULL,
    created_at DATETIME2 NOT NULL,
    reviewed_at DATETIME2 NULL,
    review_note NVARCHAR(500) NULL
);

CREATE TABLE dbo.prescription_line (
    prescription_line_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    prescription_id BIGINT NOT NULL REFERENCES dbo.prescription(prescription_id) ON DELETE CASCADE,
    product_id BIGINT NULL REFERENCES dbo.product(product_id),
    prescribed_item_text NVARCHAR(300) NOT NULL,
    directions_text NVARCHAR(500) NOT NULL,
    quantity_prescribed DECIMAL(12,3) NOT NULL,
    line_status NVARCHAR(30) NOT NULL
);

CREATE TABLE dbo.dispense (
    dispense_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    prescription_id BIGINT NOT NULL REFERENCES dbo.prescription(prescription_id),
    dispensed_by BIGINT NOT NULL REFERENCES dbo.user_account(user_id),
    dispense_status NVARCHAR(30) NOT NULL,
    dispensed_at DATETIME2 NOT NULL,
    notes NVARCHAR(500) NULL
);

CREATE TABLE dbo.dispense_line (
    dispense_line_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    dispense_id BIGINT NOT NULL REFERENCES dbo.dispense(dispense_id) ON DELETE CASCADE,
    prescription_line_id BIGINT NOT NULL REFERENCES dbo.prescription_line(prescription_line_id),
    product_id BIGINT NOT NULL REFERENCES dbo.product(product_id),
    quantity_dispensed DECIMAL(12,3) NOT NULL,
    description_snapshot NVARCHAR(350) NOT NULL
);

CREATE TABLE dbo.dispense_batch_allocation (
    dispense_allocation_id BIGINT IDENTITY(1,1) PRIMARY KEY,
    dispense_line_id BIGINT NOT NULL REFERENCES dbo.dispense_line(dispense_line_id) ON DELETE CASCADE,
    batch_id BIGINT NOT NULL REFERENCES dbo.batch(batch_id),
    quantity_allocated DECIMAL(12,3) NOT NULL,
    stock_movement_id BIGINT NOT NULL UNIQUE REFERENCES dbo.stock_movement(movement_id)
);
