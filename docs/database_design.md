# Pharmacy Management System — Database Design

**Document status:** Project baseline  
**Project type:** College database course project  
**Version:** 1.0  
**Related documents:** Project Brief and Scope; Requirements Specification; Use Cases and Workflows; Role and Permissions Matrix

## 1. Design goals

The database must keep the product catalogue separate from batch stock, preserve transaction history, prevent invalid references, and support the system's sales, prescription, purchasing, and audit workflows. Table and column names use `snake_case`. The selected database is Microsoft SQL Server 2025; the backend uses EF Core 10 migrations.

Use SQL Server types: `BIGINT IDENTITY` keys, `NVARCHAR` text, `BIT` booleans, `DATE` calendar dates, `DATETIME2` UTC timestamps, `DECIMAL(12,2)` money, `DECIMAL(12,3)` quantities, and `CHAR(3)` currency codes. API IDs are serialized as strings.

## 2. Entity relationship diagrams

### 2.1 Product catalogue and inventory

```mermaid
erDiagram
    PRODUCT ||--o{ PRODUCT_ALIAS : has
    PRODUCT ||--o{ BATCH : stocked_as
    SUPPLIER ||--o{ BATCH : supplies
    BATCH ||--o{ STOCK_MOVEMENT : changes
    USER_ACCOUNT ||--o{ STOCK_MOVEMENT : records
```

### 2.2 Purchasing and receiving

```mermaid
erDiagram
    SUPPLIER ||--o{ PURCHASE_ORDER : receives
    USER_ACCOUNT ||--o{ PURCHASE_ORDER : creates
    PURCHASE_ORDER ||--|{ PURCHASE_ORDER_LINE : contains
    PRODUCT ||--o{ PURCHASE_ORDER_LINE : ordered_as
    PURCHASE_ORDER ||--o{ GOODS_RECEIPT : fulfilled_by
    GOODS_RECEIPT ||--|{ GOODS_RECEIPT_LINE : contains
    PURCHASE_ORDER_LINE ||--o{ GOODS_RECEIPT_LINE : received_against
    BATCH ||--o{ GOODS_RECEIPT_LINE : created_or_received
```

### 2.3 Sales and payments

```mermaid
erDiagram
    USER_ACCOUNT ||--o{ SALE : processes
    SALE ||--|{ SALE_LINE : contains
    PRODUCT ||--o{ SALE_LINE : sold_as
    SALE ||--|| PAYMENT : paid_by
    SALE_LINE ||--|{ SALE_BATCH_ALLOCATION : allocated_from
    BATCH ||--o{ SALE_BATCH_ALLOCATION : supplies
    STOCK_MOVEMENT ||--o| SALE_BATCH_ALLOCATION : records
```

### 2.4 Prescriptions and dispensing

```mermaid
erDiagram
    PATIENT ||--o{ PRESCRIPTION : has
    PRESCRIBER ||--o{ PRESCRIPTION : issues
    USER_ACCOUNT ||--o{ PRESCRIPTION : reviews
    PRESCRIPTION ||--|{ PRESCRIPTION_LINE : contains
    PRESCRIPTION ||--o{ DISPENSE : fulfilled_by
    DISPENSE ||--|{ DISPENSE_LINE : contains
    PRESCRIPTION_LINE ||--o{ DISPENSE_LINE : dispenses
    DISPENSE_LINE ||--|{ DISPENSE_BATCH_ALLOCATION : allocated_from
    BATCH ||--o{ DISPENSE_BATCH_ALLOCATION : supplies
```

### 2.5 User roles and audit

```mermaid
erDiagram
    ROLE ||--o{ USER_ACCOUNT : assigned_to
    USER_ACCOUNT ||--o{ AUDIT_LOG : performs
```

## 3. Relational schema

`PK` = primary key; `FK` = foreign key; `UQ` = unique constraint. Use a stable surrogate ID for each table unless the team documents a better natural key.

### 3.1 Users and roles

| Table | Columns and keys |
|---|---|
| `role` | `role_id PK`, `role_name UQ` (`Admin`, `Pharmacist`, `Inventory`) |
| `user_account` | `user_id PK`, `role_id FK → role`, `username UQ`, `password_hash`, `full_name`, `email` nullable, `is_active`, `created_at`, `updated_at` |
| `audit_log` | `audit_id PK`, `actor_user_id FK → user_account`, `action`, `target_type`, `target_id`, `reason` nullable, `occurred_at`, `details` (structured data if needed; do not store secrets or unnecessary patient details) |

The prototype uses one role per user. `password_hash` stores a secure hash produced by an appropriate authentication library; never store a plaintext password. Deactivate accounts rather than deleting them.

### 3.2 Product catalogue

| Table | Columns and keys |
|---|---|
| `product` | `product_id PK`, `product_code UQ`, `barcode` nullable and unique when present, `brand_name`, `generic_name` nullable, `strength` nullable, `dosage_form` nullable, `pack_size` nullable, `unit_of_measure`, `manufacturer` nullable, `category`, `prescription_class`, `sale_price`, `currency_code`, `is_active`, `created_at`, `updated_at` |
| `product_alias` | `alias_id PK`, `product_id FK → product`, `alias_text`, `normalized_alias`, `UNIQUE(product_id, normalized_alias)` |

A product row describes a catalogue item, not a stock lot. If the team needs multiple ingredients per product, add `ingredient` and `product_ingredient` bridge tables later; do not store a list of ingredients in a delimited text field.

### 3.3 Inventory

| Table | Columns and keys |
|---|---|
| `batch` | `batch_id BIGINT IDENTITY PK`, `product_id FK → product`, `supplier_id FK → supplier` nullable, `lot_number NVARCHAR(100)`, `received_date DATE`, `expiry_date DATE` nullable only for non-medicine products, `quantity_received DECIMAL(12,3)`, `quantity_available DECIMAL(12,3)`, `unit_cost DECIMAL(12,2)`, `status`, `created_at DATETIME2` UTC, `UNIQUE(product_id, supplier_id, lot_number, expiry_date)` |
| `stock_movement` | `movement_id BIGINT IDENTITY PK`, `batch_id FK → batch`, `user_id FK → user_account`, `movement_type`, `quantity_delta DECIMAL(12,3)` signed/nonzero, `reason`, `occurred_at DATETIME2` UTC, `source_type`, `source_id` nullable; each source event is idempotent |

`quantity_delta` is signed: receipts increase stock; sales, dispensing, wastage, and supplier returns decrease it; approved customer returns or count corrections may increase or decrease it. `quantity_available` is stored and updated in the same SQL transaction as each stock movement. The movement ledger is the audit history and balances are reconciled against it.

A batch is not eligible for sale/dispense when expired, recalled, quarantined, or depleted, even if its recorded quantity is positive.

### 3.4 Suppliers and purchasing

| Table | Columns and keys |
|---|---|
| `supplier` | `supplier_id PK`, `supplier_name`, `contact_name` nullable, `phone` nullable, `email` nullable, `address` nullable, `is_active`, `created_at` |
| `purchase_order` | `purchase_order_id PK`, `supplier_id FK → supplier`, `created_by FK → user_account`, `order_status`, `ordered_at`, `expected_delivery_date` nullable, `reference` nullable, `notes` nullable |
| `purchase_order_line` | `purchase_order_line_id PK`, `purchase_order_id FK → purchase_order`, `product_id FK → product`, `quantity_ordered`, `expected_unit_cost`, `line_status` |
| `goods_receipt` | `goods_receipt_id PK`, `purchase_order_id FK → purchase_order`, `received_by FK → user_account`, `supplier_document_reference` nullable, `received_at`, `status` |
| `goods_receipt_line` | `goods_receipt_line_id PK`, `goods_receipt_id FK → goods_receipt`, `purchase_order_line_id FK → purchase_order_line`, `batch_id FK → batch`, `quantity_received`, `discrepancy_reason` nullable, `stock_movement_id FK → stock_movement UQ` |

Model a separate receipt line for each product/batch combination. This allows one purchase order line to arrive in multiple deliveries or lots. A receipt shall not increase stock until it is confirmed.

### 3.5 Point of sale

| Table | Columns and keys |
|---|---|
| `sale` | `sale_id BIGINT IDENTITY PK`, `processed_by FK → user_account`, `sale_status`, `created_at DATETIME2` UTC, `subtotal DECIMAL(12,2)`, `grand_total DECIMAL(12,2)`, `currency_code CHAR(3)` fixed `EGP`, `customer_id FK → customer` nullable |
| `sale_line` | `sale_line_id BIGINT IDENTITY PK`, `sale_id FK → sale`, `product_id FK → product`, `quantity DECIMAL(12,3)`, `unit_price_snapshot DECIMAL(12,2)`, `line_total DECIMAL(12,2)`, `description_snapshot` |
| `payment` | `payment_id BIGINT IDENTITY PK`, `sale_id FK → sale UQ`, `payment_method` (`cash` or `card`), `amount DECIMAL(12,2)`, `payment_status`, `recorded_at DATETIME2` UTC, `reference` nullable |
| `sale_batch_allocation` | `sale_batch_allocation_id PK`, `sale_line_id FK → sale_line`, `batch_id FK → batch`, `quantity_allocated`, `stock_movement_id FK → stock_movement UQ` |

A sale line stores price/description snapshots so later catalogue edits do not change old receipts. Each sale has exactly one completed cash or card payment and may have multiple batch allocations. For each completed sale, line quantities must equal the total allocated batch quantities for that line. Tax, discounts, and split tender are not part of the first release.

### 3.6 Customer, patient, and prescription records

| Table | Columns and keys |
|---|---|
| `customer` | `customer_id PK`, `display_name` nullable, `phone` nullable, `email` nullable, `created_at` |
| `patient` | `patient_id PK`, `display_name`, `date_of_birth` nullable, `guardian_patient_id FK → patient` nullable, `created_at`, `is_active` |
| `prescriber` | `prescriber_id PK`, `display_name`, `professional_reference` nullable, `contact_details` nullable |
| `prescription` | `prescription_id PK`, `patient_id FK → patient`, `prescriber_id FK → prescriber` nullable, `created_by FK → user_account`, `reviewed_by FK → user_account` nullable, `issue_date` nullable, `source`, `prescription_status`, `created_at`, `reviewed_at` nullable |
| `prescription_line` | `prescription_line_id PK`, `prescription_id FK → prescription`, `product_id FK → product` nullable, `prescribed_item_text`, `directions_text`, `quantity_prescribed`, `line_status` |
| `dispense` | `dispense_id PK`, `prescription_id FK → prescription`, `dispensed_by FK → user_account`, `dispense_status`, `dispensed_at`, `notes` nullable |
| `dispense_line` | `dispense_line_id PK`, `dispense_id FK → dispense`, `prescription_line_id FK → prescription_line`, `product_id FK → product`, `quantity_dispensed`, `description_snapshot` |
| `dispense_batch_allocation` | `dispense_allocation_id PK`, `dispense_line_id FK → dispense_line`, `batch_id FK → batch`, `quantity_allocated`, `stock_movement_id FK → stock_movement UQ` |

A prescription can include lines that do not map cleanly to a catalogue product, so `product_id` on `prescription_line` may be nullable while `prescribed_item_text` preserves the entered description. Dispense records store actual quantities separately from prescribed quantities. Remaining quantity can be calculated from the total committed dispense lines for a prescription line.

### 3.7 Returns

| Table | Columns and keys |
|---|---|
| `customer_return` | `customer_return_id PK`, `sale_id FK → sale`, `processed_by FK → user_account`, `reason`, `return_status`, `processed_at` |
| `customer_return_line` | `customer_return_line_id PK`, `customer_return_id FK → customer_return`, `sale_line_id FK → sale_line`, `quantity_returned`, `refund_amount`, `stock_disposition`, `batch_id FK → batch` nullable, `stock_movement_id FK → stock_movement` nullable |
| `supplier_return` | `supplier_return_id PK`, `supplier_id FK → supplier`, `processed_by FK → user_account`, `reason`, `return_status`, `processed_at` |
| `supplier_return_line` | `supplier_return_line_id PK`, `supplier_return_id FK → supplier_return`, `batch_id FK → batch`, `quantity_returned`, `stock_movement_id FK → stock_movement UQ` |

Customer and supplier returns are separated because they have different origins and permissions. A customer return does not automatically make returned stock saleable; record the disposition and only create a positive saleable stock movement when policy permits it.

## 4. Relationship cardinalities

| Relationship | Cardinality | Meaning |
|---|---|---|
| `role` → `user_account` | One to many | Each user has one role; each role can be assigned to many users. |
| `product` → `product_alias` | One to many | A product can have multiple searchable aliases. |
| `product` → `batch` | One to many | Each batch belongs to one product. |
| `batch` → `stock_movement` | One to many | Every stock movement affects one batch; a batch has a movement history. |
| `supplier` → `purchase_order` | One to many | A supplier can receive multiple orders. |
| `purchase_order` → `purchase_order_line` | One to many | An order contains one or more product lines. |
| `purchase_order` → `goods_receipt` | One to many | An order may be received in multiple deliveries. |
| `sale` → `sale_line` | One to many | A sale contains one or more items. |
| `sale` → `payment` | One to one | Each completed sale has exactly one cash or card payment. |
| `sale_line` ↔ `batch` | Many to many through `sale_batch_allocation` | One sale line may consume several lots; one batch may serve many sales. |
| `patient` → `prescription` | One to many | A patient may have multiple prescriptions. |
| `prescription` → `prescription_line` | One to many | A prescription contains one or more lines. |
| `prescription_line` → `dispense_line` | One to many | A prescription line may be dispensed across multiple events. |
| `dispense_line` ↔ `batch` | Many to many through `dispense_batch_allocation` | One dispense line may draw from multiple batches. |
| `user_account` → operational records | One to many | User references identify who created, processed, reviewed, or recorded an action. |

## 5. Constraints and validation rules

Implement these as database constraints where the selected database supports them, and also validate them in backend services:

- Every table has a primary key; foreign keys reference valid parent rows.
- `role_name`, `username`, `product_code`, and non-null barcode values are unique.
- `product_alias` is unique per product after normalization; the same alias text may map to different products when needed to handle ambiguous names.
- Quantities, prices, costs, prices, costs, and payment amounts use `DECIMAL(12,2)`; quantities use `DECIMAL(12,3)`; do not use floating-point types for money.
- `quantity_ordered`, `quantity_received`, `quantity_allocated`, `quantity_dispensed`, and `quantity_returned` must be positive where a line is created; movement quantity may be signed but must not be zero.
- `quantity_available` cannot be negative. A sale or dispense allocation cannot exceed the eligible batch balance.
- Medicine batches require an expiry date after the received date. Non-medicine batches may omit expiry. Expired status uses the date in Africa/Cairo.
- Status columns accept only values from the data dictionary; transitions are validated by the backend.
- `grand_total` equals the sum of sale line totals; the one completed payment amount equals `grand_total`. Tax, discounts, and split tender are not used.
- For completed sales, each sale line's quantity equals its batch allocations; each allocation has a corresponding stock movement.
- For completed dispensing, dispense lines and batch allocations are linked to their prescription line and corresponding stock movements.
- The same source event must not create duplicate movement records. Use unique source references or idempotency keys for receipt, sale, dispense, and return operations.
- Historical rows are not physically deleted; use status changes, deactivation, or linked reversals.

## 6. Index plan

Indexes improve common lookups but add storage and update cost. Add indexes for demonstrated query patterns and confirm the actual plan with the chosen database.

| Index | Purpose |
|---|---|
| Unique index on `product.product_code` | Exact internal product lookup. |
| Unique filtered index on non-null `product.barcode` (or equivalent) | Fast barcode lookup and duplicate prevention. |
| Index on normalized product name fields | Catalogue search and sorting; exact lookup uses the backend AVL index. |
| Index on `product_alias.normalized_alias` | Alias search. |
| Composite index on `batch(product_id, status, expiry_date)` | Find eligible/expiring batches for a product. |
| Index on `stock_movement(batch_id, occurred_at)` | Batch movement history and reconciliation. |
| Index on `purchase_order(supplier_id, order_status, ordered_at)` | Supplier order work queues. |
| Index on `goods_receipt(purchase_order_id, received_at)` | Receipt history by order. |
| Index on `sale(created_at, sale_status)` | Date-based sales reports. |
| Index on `sale_line(product_id)` | Product sales report. |
| Index on `prescription(patient_id, prescription_status, created_at)` | Patient history and work queue. |
| Index on `prescription_line(prescription_id)` | Prescription detail retrieval. |
| Index on `audit_log(actor_user_id, occurred_at)` and `audit_log(target_type, target_id)` | Audit review by actor/date or affected record. |

The AVL tree is an application-level exact-key search demonstration. SQL Server indexes support barcode and ordinary database queries; neither replaces the other.

## 7. Transaction boundaries

The backend shall use database transactions for the following operations:

1. **Checkout:** validate user and basket → lock/recheck eligible batches → create sale and lines → create one payment → create batch allocations and stock movements → update balances/status → commit.
2. **Dispense:** verify pharmacist and prescription state → verify remaining quantity → lock/recheck eligible batches → create dispense and lines → create allocations and movements → update prescription status → commit.
3. **Goods receipt:** validate order and receipt lines → create/update batches → write receipt movements → update received quantities and order status → commit.
4. **Adjustment/return:** validate permission, reason, quantity, and disposition → create return/adjustment and movement → update balance → commit.

If a required step fails, roll back the entire operation. Use the database's locking/concurrency mechanism to prevent two checkouts from consuming the same remaining stock.

## 8. Normalization notes

- Separate products, batches, suppliers, sales, sale lines, payments, prescriptions, and prescription lines into distinct relations.
- Store one value per field; do not put lists of product IDs, aliases, batches, or payments in a text column.
- Use bridge tables for many-to-many relationships such as sale lines to batches.
- Keep descriptive snapshots on completed transaction lines where historical values must remain stable; these are intentional snapshots, not live copies of the current catalogue.
- If storing both inventory balances and a stock movement ledger, document the update and reconciliation rule to avoid contradictory quantities.

## 9. Implemented schema conventions

Use SQL Server 2025 with EF Core 10 migrations. Keys use `BIGINT IDENTITY`; API IDs are strings. Money uses `DECIMAL(12,2)` in EGP; quantities use `DECIMAL(12,3)`. Store UTC timestamps in `DATETIME2` and format them for Africa/Cairo in the UI. Batch uniqueness uses product, supplier, lot number, and expiry date. `quantity_available` is stored and updated transactionally with each stock movement. Medicine expiry is required; non-medicine expiry may be null. Checkout uses FEFO and records one cash or card payment per sale; no tax, discount, or split-tender columns are present.
