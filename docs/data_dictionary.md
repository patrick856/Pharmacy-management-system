# Pharmacy Management System — Data Dictionary

**Document status:** Project baseline  
**Project type:** College database course project  
**Version:** 1.0  
**Related document:** Database Design

## 1. Conventions

The schema uses Microsoft SQL Server 2025 with EF Core 10 migrations. Database names use `snake_case`.

| Logical field | SQL Server type / convention |
|---|---|
| Primary key | `BIGINT IDENTITY(1,1)`; API serializes IDs as strings. |
| Foreign key | `BIGINT` referencing the parent's primary key. |
| Text | Unicode `NVARCHAR(n)` using the field-specific lengths listed below. |
| Boolean | `BIT`. |
| Money | `DECIMAL(12,2)` in EGP; never use floating point. |
| Quantity | `DECIMAL(12,3)` with an explicit unit of measure. |
| Date | `DATE`. |
| Timestamp | `DATETIME2` stored in UTC; API uses ISO 8601 UTC; UI displays Africa/Cairo time. |
| Status | `NVARCHAR(30)` constrained to the exact values in Section 8. |

`Required` means `NOT NULL` unless marked optional. `PK` = primary key; `FK` = foreign key; `UQ` = unique constraint. API JSON uses `camelCase`; values and status names are identical across database, API, and frontend.
## 2. Users and permissions

### `role`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `role_id` | ID | Yes | PK | Unique role identifier. |
| `role_name` | TEXT | Yes | UQ; allowed values: `Admin`, `Pharmacist`, `Inventory` | Application role assigned to a user. |

### `user_account`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `user_id` | ID | Yes | PK | Unique user identifier. |
| `role_id` | ID | Yes | FK → `role.role_id` | User's single application role. |
| `username` | TEXT | Yes | UQ; normalized consistently | Login name. |
| `password_hash` | TEXT | Yes | Never store plaintext | Secure password hash produced by the chosen authentication library. |
| `full_name` | TEXT | Yes | — | Staff member's display name. |
| `email` | TEXT | No | Validate format when provided | Optional contact/recovery address. |
| `is_active` | BOOLEAN | Yes | Default true | Whether the account may sign in. Deactivate instead of deleting history. |
| `created_at` | DATETIME2 | Yes | — | Account creation time. |
| `updated_at` | DATETIME2 | Yes | — | Most recent account update time. |

### `audit_log`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `audit_id` | ID | Yes | PK | Unique audit event identifier. |
| `actor_user_id` | ID | Yes | FK → `user_account.user_id` | User who performed the action. |
| `action` | TEXT | Yes | Use agreed action vocabulary | Action such as `stock.adjusted`, `sale.refunded`, or `user.role_changed`. |
| `target_type` | TEXT | Yes | Use canonical entity names | Type of affected record. |
| `target_id` | ID/TEXT | Yes | — | Identifier of affected record. |
| `reason` | TEXT | No | Required for selected sensitive actions | User-entered reason for an adjustment, reversal, or override. |
| `occurred_at` | DATETIME2 | Yes | — | Time the event occurred. |
| `details` | NVARCHAR(MAX) JSON | No | Exclude secrets and unnecessary personal/health data | Minimal non-sensitive metadata useful for audit review. |

## 3. Product catalogue and inventory

### `product`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `product_id` | ID | Yes | PK | Unique catalogue product identifier. |
| `product_code` | TEXT | Yes | UQ | Internal product code. |
| `barcode` | TEXT | No | UQ when present | Scannable product code. |
| `brand_name` | TEXT | Yes | — | Brand or display name. |
| `generic_name` | TEXT | No | — | Generic/active ingredient name where known. |
| `strength` | TEXT | No | Keep units in value, e.g. `500 mg` | Strength as catalogue data; not a dosing instruction. |
| `dosage_form` | TEXT | No | — | Form such as tablet, capsule, or liquid. |
| `pack_size` | NVARCHAR(100) | No | Include unit in display text | Pack size as supplied/sold. |
| `unit_of_measure` | NVARCHAR(20) | Yes | `pack`, `piece`, `mL`, or `g` | Unit used for stock and sale quantity. |
| `manufacturer` | TEXT | No | — | Manufacturer or marketed-by name. |
| `category` | NVARCHAR(40) | Yes | `medicine`, `medical_supply`, or `personal_care` | Catalogue category. |
| `prescription_class` | NVARCHAR(30) | Yes | `prescription_only`, `OTC`, or `not_applicable` | Workflow classification; it does not make clinical or legal decisions. |
| `sale_price` | DECIMAL(12,2) | Yes | Nonnegative | Current catalogue sale price in EGP. |
| `currency_code` | CHAR(3) | Yes | Fixed value `EGP` | Currency of catalogue price. |
| `is_active` | BOOLEAN | Yes | Default true | Whether the product is available for new catalogue operations. |
| `created_at` | DATETIME2 | Yes | — | Product creation time. |
| `updated_at` | DATETIME2 | Yes | — | Most recent product update time. |

### `product_alias`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `alias_id` | ID | Yes | PK | Unique alias identifier. |
| `product_id` | ID | Yes | FK → `product.product_id` | Product this alias points to. |
| `alias_text` | TEXT | Yes | — | Searchable alternate name as entered/displayed. |
| `normalized_alias` | TEXT | Yes | UQ with `product_id` | Normalized alias used for matching, e.g. trimmed and case-folded. |

### `supplier`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `supplier_id` | ID | Yes | PK | Unique supplier identifier. |
| `supplier_name` | TEXT | Yes | — | Supplier's business/display name. |
| `contact_name` | TEXT | No | — | Supplier contact person. |
| `phone` | TEXT | No | Store as text to preserve symbols/country prefix | Supplier phone number. |
| `email` | TEXT | No | Validate format when provided | Supplier email address. |
| `address` | TEXT | No | — | Supplier address. |
| `is_active` | BOOLEAN | Yes | Default true | Whether supplier can be used for new orders. |
| `created_at` | DATETIME2 | Yes | — | Supplier record creation time. |

### `batch`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `batch_id` | BIGINT IDENTITY | Yes | PK | Unique stock-batch identifier. |
| `product_id` | BIGINT | Yes | FK → `product.product_id` | Product represented by this lot. |
| `supplier_id` | BIGINT | No | FK → `supplier.supplier_id` | Supplier/source, when known. |
| `lot_number` | NVARCHAR(100) | Yes | Unique with product, supplier, and expiry date | Manufacturer or supplier lot reference. |
| `received_date` | DATE | Yes | — | Date stock was received. |
| `expiry_date` | DATE | Conditional | Required for medicine; nullable for non-medicine; after received date when present | Batch expiry date. |
| `quantity_received` | DECIMAL(12,3) | Yes | Positive | Original quantity recorded at receipt. |
| `quantity_available` | DECIMAL(12,3) | Yes | Nonnegative; transactionally updated | Current balance, reconciled against stock movements. |
| `unit_cost` | DECIMAL(12,2) | Yes | Nonnegative | Cost per stock unit in EGP at receipt. |
| `status` | NVARCHAR(30) | Yes | `available`, `quarantined`, `recalled`, `expired`, `depleted` | Batch state controlling sale/dispense eligibility. |
| `created_at` | DATETIME2 | Yes | UTC | Batch record creation time. |

### `stock_movement`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `movement_id` | BIGINT IDENTITY | Yes | PK | Unique stock movement identifier. |
| `batch_id` | BIGINT | Yes | FK → `batch.batch_id` | Batch whose balance changes. |
| `user_id` | BIGINT | Yes | FK → `user_account.user_id` | User responsible for the movement. |
| `movement_type` | NVARCHAR(30) | Yes | `receipt`, `sale`, `dispense`, `customer_return`, `supplier_return`, `adjustment`, `wastage` | Reason category for quantity change. |
| `quantity_delta` | DECIMAL(12,3) | Yes | Nonzero; signed | Quantity added to or removed from the batch balance. |
| `reason` | NVARCHAR(500) | Conditional | Required for adjustments, wastage, returns, and overrides | Explanation of the movement. |
| `occurred_at` | DATETIME2 | Yes | UTC | Time the movement was recorded. |
| `source_type` | NVARCHAR(40) | No | Canonical source entity | Type of event that caused this movement. |
| `source_id` | NVARCHAR(100) | No | Unique with source type when present | Related transaction/allocation; prevents duplicate movement creation. |

`quantity_available` is stored and updated in the same SQL transaction as each movement. The movement ledger is immutable and used for audit/reconciliation. Quarantine and release change batch status and create audit events; they do not create zero-quantity stock movements.
## 4. Purchasing and receiving

### `purchase_order`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `purchase_order_id` | ID | Yes | PK | Unique order identifier. |
| `supplier_id` | ID | Yes | FK → `supplier.supplier_id` | Supplier receiving the order. |
| `created_by` | ID | Yes | FK → `user_account.user_id` | Inventory user who created the order. |
| `order_status` | NVARCHAR(30) | Yes | `draft`, `submitted`, `partially_received`, `received`, `cancelled` | Order workflow status. |
| `ordered_at` | DATETIME2 | Yes | — | Time the order was created, stored in UTC. |
| `expected_delivery_date` | DATE | No | — | Expected delivery date, if known. |
| `reference` | TEXT | No | — | External order reference. |
| `notes` | TEXT | No | Avoid unnecessary personal data | Operational notes. |

### `purchase_order_line`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `purchase_order_line_id` | ID | Yes | PK | Unique order-line identifier. |
| `purchase_order_id` | ID | Yes | FK → `purchase_order.purchase_order_id` | Parent purchase order. |
| `product_id` | ID | Yes | FK → `product.product_id` | Product being ordered. |
| `quantity_ordered` | DECIMAL(12,3) | Yes | Positive | Quantity requested from supplier. |
| `expected_unit_cost` | DECIMAL(12,3) | Yes | Nonnegative | Expected cost per unit. |
| `line_status` | NVARCHAR(30) | Yes | `open`, `partially_received`, `received`, `cancelled` | Status for this order line. |

### `goods_receipt`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `goods_receipt_id` | ID | Yes | PK | Unique delivery receipt identifier. |
| `purchase_order_id` | ID | Yes | FK → `purchase_order.purchase_order_id` | Order being fulfilled. |
| `received_by` | ID | Yes | FK → `user_account.user_id` | Inventory user recording the delivery. |
| `supplier_document_reference` | TEXT | No | — | Supplier invoice/delivery note reference. |
| `received_at` | DATETIME2 | Yes | — | Time delivery was recorded. |
| `status` | NVARCHAR(30) | Yes | `confirmed`, `cancelled` | Receipt workflow status. |

### `goods_receipt_line`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `goods_receipt_line_id` | ID | Yes | PK | Unique received-line identifier. |
| `goods_receipt_id` | ID | Yes | FK → `goods_receipt.goods_receipt_id` | Parent receipt. |
| `purchase_order_line_id` | ID | Yes | FK → `purchase_order_line.purchase_order_line_id` | Order line fulfilled by this receipt line. |
| `batch_id` | ID | Yes | FK → `batch.batch_id` | Batch received on this line. |
| `quantity_received` | DECIMAL(12,3) | Yes | Positive | Quantity received for this product/batch combination. |
| `discrepancy_reason` | TEXT | No | Required if a discrepancy is recorded | Explanation of over/under delivery or other mismatch. |
| `stock_movement_id` | ID | Yes | FK → `stock_movement.movement_id`, UQ | Movement that records the receipt into stock. |

## 5. Sales and payments

### `customer`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `customer_id` | ID | Yes | PK | Optional customer/account identifier for a sale. |
| `display_name` | TEXT | No | — | Customer display name when collected. |
| `phone` | TEXT | No | Store as text | Optional contact phone. |
| `email` | TEXT | No | Validate format when provided | Optional contact email. |
| `created_at` | DATETIME2 | Yes | — | Record creation time. |

### `sale`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `sale_id` | ID | Yes | PK | Unique sale identifier. |
| `processed_by` | ID | Yes | FK → `user_account.user_id` | Pharmacist who processed the sale and payment. |
| `sale_status` | NVARCHAR(30) | Yes | `completed`, `partially_refunded`, `refunded` | Sale workflow status. |
| `created_at` | DATETIME2 | Yes | — | Time the sale was completed, stored in UTC. |
| `subtotal` | DECIMAL(12,2) | Yes | Nonnegative | Sum of sale line totals before refunds. |
| `grand_total` | DECIMAL(12,2) | Yes | Equals subtotal; EGP | Final amount payable. |
| `currency_code` | CHAR(3) | Yes | Fixed `EGP` | Currency for this sale snapshot. |
| `customer_id` | ID | No | FK → `customer.customer_id` | Customer record, if the workflow collects one. |

### `sale_line`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `sale_line_id` | ID | Yes | PK | Unique sale-line identifier. |
| `sale_id` | ID | Yes | FK → `sale.sale_id` | Parent sale. |
| `product_id` | ID | Yes | FK → `product.product_id` | Product sold. |
| `quantity` | DECIMAL(12,3) | Yes | Positive | Number of sale units. |
| `unit_price_snapshot` | DECIMAL(12,2) | Yes | Nonnegative, EGP | Unit price when sold; unchanged by later catalogue edits. |
| `line_total` | DECIMAL(12,2) | Yes | `quantity * unit_price_snapshot`; EGP | Final line total. |
| `description_snapshot` | TEXT | Yes | — | Product description as shown on receipt at sale time. |

### `payment`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `payment_id` | ID | Yes | PK | Unique payment record. |
| `sale_id` | ID | Yes | FK → `sale.sale_id` | Sale this payment applies to. |
| `payment_method` | NVARCHAR(10) | Yes | `cash` or `card`; one payment per sale | Payment method label; do not store card credentials. |
| `amount` | DECIMAL(12,2) | Yes | Equals sale grand total; EGP | Amount recorded for this payment. |
| `payment_status` | NVARCHAR(30) | Yes | `completed`, `reversed` | Payment state. |
| `recorded_at` | DATETIME2 | Yes | — | Time payment was recorded. |
| `reference` | TEXT | No | Store safe reference only | External receipt/transaction reference, not secret credentials. |

### `sale_batch_allocation`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `sale_batch_allocation_id` | ID | Yes | PK | Unique allocation identifier. |
| `sale_line_id` | ID | Yes | FK → `sale_line.sale_line_id` | Sale line receiving stock. |
| `batch_id` | ID | Yes | FK → `batch.batch_id` | Source batch. |
| `quantity_allocated` | DECIMAL(12,3) | Yes | Positive | Quantity taken from this batch for the sale line. |
| `stock_movement_id` | ID | Yes | FK → `stock_movement.movement_id`, UQ | Movement recording this stock deduction. |

## 6. Patients and prescriptions

### `patient`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `patient_id` | ID | Yes | PK | Unique patient identifier. |
| `display_name` | TEXT | Yes | Fictional data for project | Patient display name. |
| `date_of_birth` | DATE | No | Must not be a future date | Optional date of birth if needed for the prototype. |
| `guardian_patient_id` | ID | No | FK → `patient.patient_id` | Optional link to guardian record. |
| `created_at` | DATETIME2 | Yes | — | Patient record creation time. |
| `is_active` | BOOLEAN | Yes | Default true | Whether the profile is active for new workflows. |

### `prescriber`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `prescriber_id` | ID | Yes | PK | Unique prescriber reference. |
| `display_name` | TEXT | Yes | Fictional data for project | Prescriber display name. |
| `professional_reference` | TEXT | No | — | Optional fictional registration/reference value. |
| `contact_details` | TEXT | No | Minimal data only | Contact detail used for documented clarification workflow. |

### `prescription`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `prescription_id` | ID | Yes | PK | Unique prescription identifier. |
| `patient_id` | ID | Yes | FK → `patient.patient_id` | Patient for whom it was recorded. |
| `prescriber_id` | ID | No | FK → `prescriber.prescriber_id` | Prescriber when known. |
| `created_by` | ID | Yes | FK → `user_account.user_id` | Pharmacist who entered the record. |
| `reviewed_by` | ID | No | FK → `user_account.user_id` | Pharmacist who reviewed it, when reviewed. |
| `issue_date` | DATE | No | — | Date written/issued, if available. |
| `source` | NVARCHAR(30) | Yes | `paper`, `manual_entry`, `other` | Where the prescription information came from. |
| `prescription_status` | NVARCHAR(30) | Yes | See Section 8 | Current workflow status. |
| `created_at` | DATETIME2 | Yes | — | Time the system record was created. |
| `reviewed_at` | DATETIME2 | No | Required when status indicates reviewed | Time pharmacist review was recorded. |

### `prescription_line`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `prescription_line_id` | ID | Yes | PK | Unique prescription-line identifier. |
| `prescription_id` | ID | Yes | FK → `prescription.prescription_id` | Parent prescription. |
| `product_id` | ID | No | FK → `product.product_id` | Catalogue match if confidently identified. |
| `prescribed_item_text` | TEXT | Yes | Store as entered; no inferred correction | Prescribed item description. |
| `directions_text` | TEXT | Yes | Store as entered; do not invent directions | Directions exactly as recorded from source. |
| `quantity_prescribed` | DECIMAL(12,3) | Yes | Positive | Prescribed quantity. |
| `line_status` | NVARCHAR(30) | Yes | `pending_review`, `ready`, `partially_dispensed`, `dispensed`, `awaiting_stock`, `awaiting_clarification`, or `cancelled` | Current line workflow state. |

### `dispense`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `dispense_id` | ID | Yes | PK | Unique dispense event identifier. |
| `prescription_id` | ID | Yes | FK → `prescription.prescription_id` | Prescription being fulfilled. |
| `dispensed_by` | ID | Yes | FK → `user_account.user_id` | Pharmacist responsible for dispense event. |
| `dispense_status` | NVARCHAR(30) | Yes | `completed` or `cancelled` | State of this dispense event. |
| `dispensed_at` | DATETIME2 | Yes | — | Time dispense event was recorded. |
| `notes` | TEXT | No | Operational notes only | Minimal notes needed for the workflow. |

### `dispense_line`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `dispense_line_id` | ID | Yes | PK | Unique dispense-line identifier. |
| `dispense_id` | ID | Yes | FK → `dispense.dispense_id` | Parent dispense event. |
| `prescription_line_id` | ID | Yes | FK → `prescription_line.prescription_line_id` | Prescription line being fulfilled. |
| `product_id` | ID | Yes | FK → `product.product_id` | Catalogue product dispensed. |
| `quantity_dispensed` | DECIMAL(12,3) | Yes | Positive; cumulative amount cannot exceed allowed remainder | Quantity dispensed in this event. |
| `description_snapshot` | TEXT | Yes | — | Product description at dispense time. |

### `dispense_batch_allocation`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `dispense_allocation_id` | ID | Yes | PK | Unique batch allocation identifier. |
| `dispense_line_id` | ID | Yes | FK → `dispense_line.dispense_line_id` | Dispense line receiving the stock. |
| `batch_id` | ID | Yes | FK → `batch.batch_id` | Source stock batch. |
| `quantity_allocated` | DECIMAL(12,3) | Yes | Positive; batch must be eligible | Quantity drawn from the batch. |
| `stock_movement_id` | ID | Yes | FK → `stock_movement.movement_id`, UQ | Movement recording the stock deduction. |

Prescription statuses are `pending_review`, `ready`, `partially_dispensed`, `dispensed`, `awaiting_stock`, `awaiting_clarification`, and `cancelled`, matching Section 8.

## 7. Returns

### `customer_return`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `customer_return_id` | ID | Yes | PK | Unique customer-return identifier. |
| `sale_id` | ID | Yes | FK → `sale.sale_id` | Original sale being reversed. |
| `processed_by` | ID | Yes | FK → `user_account.user_id` | Admin or Pharmacist who processed the return. |
| `reason` | TEXT | Yes | — | Return reason. |
| `return_status` | NVARCHAR(30) | Yes | `completed` or `cancelled` | Return workflow state. |
| `processed_at` | DATETIME2 | Yes | — | Time return was recorded. |

### `customer_return_line`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `customer_return_line_id` | ID | Yes | PK | Unique returned-item line. |
| `customer_return_id` | ID | Yes | FK → `customer_return.customer_return_id` | Parent return. |
| `sale_line_id` | ID | Yes | FK → `sale_line.sale_line_id` | Original sale line returned. |
| `quantity_returned` | DECIMAL(12,3) | Yes | Positive; cumulative returns cannot exceed quantity sold | Number of units returned. |
| `refund_amount` | DECIMAL(12,3) | Yes | Nonnegative; cannot exceed eligible remaining amount | Amount refunded for this line. |
| `stock_disposition` | NVARCHAR(30) | Yes | `quarantine`, `wastage`, `restock_eligible`, `no_stock_return` | Recorded handling of the returned item. Returned stock is quarantined unless an eligible disposition is recorded. |
| `batch_id` | ID | No | FK → `batch.batch_id` | Original/identified batch if known. |
| `stock_movement_id` | ID | No | FK → `stock_movement.movement_id`, UQ | Movement if the disposition changes inventory. |

### `supplier_return`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `supplier_return_id` | ID | Yes | PK | Unique supplier-return identifier. |
| `supplier_id` | ID | Yes | FK → `supplier.supplier_id` | Supplier receiving the return. |
| `processed_by` | ID | Yes | FK → `user_account.user_id` | Inventory user who processed the return. |
| `reason` | TEXT | Yes | — | Reason for returning supplier stock. |
| `return_status` | NVARCHAR(30) | Yes | `completed` or `cancelled` | Supplier-return workflow state. |
| `processed_at` | DATETIME2 | Yes | — | Time supplier return was recorded. |

### `supplier_return_line`

| Field | Type | Required? | Key / validation | Meaning |
|---|---|---:|---|---|
| `supplier_return_line_id` | ID | Yes | PK | Unique supplier-return line. |
| `supplier_return_id` | ID | Yes | FK → `supplier_return.supplier_return_id` | Parent return. |
| `batch_id` | ID | Yes | FK → `batch.batch_id` | Batch returned. |
| `quantity_returned` | DECIMAL(12,3) | Yes | Positive; cannot exceed eligible on-hand quantity | Quantity returned. |
| `stock_movement_id` | ID | Yes | FK → `stock_movement.movement_id`, UQ | Movement reducing stock. |

## 8. Shared status vocabulary

These values are canonical across SQL Server, the API, and the frontend. Backend validation enforces allowed transitions.

| Entity | Allowed values |
|---|---|
| `product.is_active` | `true`, `false` |
| `batch.status` | `available`, `quarantined`, `recalled`, `expired`, `depleted` |
| `purchase_order.order_status` | `draft`, `submitted`, `partially_received`, `received`, `cancelled` |
| `purchase_order_line.line_status` | `open`, `partially_received`, `received`, `cancelled` |
| `goods_receipt.status` | `draft`, `confirmed`, `cancelled` |
| `sale.sale_status` | `completed`, `partially_refunded`, `refunded` |
| `payment.payment_status` | `completed`, `reversed` |
| `prescription.source` | `paper`, `manual_entry`, `other` |
| `prescription.prescription_status` | `pending_review`, `ready`, `partially_dispensed`, `dispensed`, `awaiting_stock`, `awaiting_clarification`, `cancelled` |
| `dispense.dispense_status` | `completed`, `cancelled` |
| Return status | `completed`, `cancelled` |

## 9. Cross-table rules

- Every foreign key references an existing row; historical IDs are not reused.
- A batch's product must match the product on its receipt, sale, and dispense records.
- For a completed sale, each sale-line quantity equals its total batch-allocation quantity.
- For a completed dispense line, dispensed quantity equals total batch-allocation quantity.
- Each allocation references a movement for the same batch and signed quantity.
- Completed dispense quantity cannot exceed the prescribed quantity minus previous completed dispenses.
- Each completed sale has exactly one completed cash or card payment equal to `grand_total`.
- A returned quantity cannot exceed the quantity originally sold minus previous completed returns.
- Audit and transaction history is retained; cancellation and correction workflows do not physically delete it.

## 10. Shared storage and status rules

- Store UTC `DATETIME2` values. API dates use `YYYY-MM-DD`; timestamps use ISO 8601 UTC. The UI displays timestamps in Africa/Cairo time.
- Use EGP for all monetary fields. Money uses `DECIMAL(12,2)`; quantities use `DECIMAL(12,3)` with units.
- Medicine batches require `expiry_date`; non-medicine batches may have a null expiry date. Batch uniqueness uses product, supplier, lot number, and expiry date.
- Store `quantity_available` and update it in the same SQL transaction as the immutable stock-movement ledger; reconcile balances against ledger entries.
- Checkout creates a completed sale directly and atomically, with one cash or card payment and FEFO stock allocation. Tax, discounts, and split tender are excluded.
- Batch status changes are audited. Stock movements record nonzero quantity changes only.
- Categories are `medicine`, `medical_supply`, and `personal_care`; prescription class is `prescription_only`, `OTC`, or `not_applicable`.
