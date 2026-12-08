# Pharmacy Management System — Use Cases and Workflows

**Document status:** Project baseline  
**Project type:** College database course project  
**Version:** 1.0  
**Related documents:** Project Brief and Scope; Requirements Specification

## 1. Purpose

This document describes the main interactions users have with the pharmacy system. Each workflow lists its primary actor, starting conditions, successful path, and important alternate or failure paths. Use case IDs connect the workflows to the requirements and later to screens, API operations, database rules, and tests.

Only the three agreed roles appear here: **Admin**, **Pharmacist** (including cashier duties), and **Inventory**. The final action-by-action authorization will be recorded in the Role and Permissions Matrix. The backend must enforce it.

## 2. Role overview

| Role | Main use cases |
|---|---|
| Admin | Sign in, manage user accounts and permissions, view audit records, view system-wide reports |
| Pharmacist | Search products, maintain permitted catalogue data, process sales, receive/review/dispense prescriptions, process permitted refunds, view relevant reports |
| Inventory | Search products, maintain permitted catalogue data, manage suppliers and purchase orders, receive deliveries, manage batch stock and stock counts/adjustments, process supplier returns, view inventory reports |

## 3. Use case index

| ID | Use case | Primary actor |
|---|---|---|
| UC-01 | Sign in | Admin, Pharmacist, Inventory |
| UC-02 | Search product catalogue | Admin, Pharmacist, Inventory |
| UC-03 | Maintain a product record | Authorized role (per permissions matrix) |
| UC-04 | Create and submit purchase order | Inventory |
| UC-05 | Receive delivery into batch inventory | Inventory |
| UC-06 | Record stock count or adjustment | Inventory |
| UC-07 | Complete an over-the-counter sale | Pharmacist |
| UC-08 | Review and dispense a prescription | Pharmacist |
| UC-09 | Void or refund a sale | Pharmacist with permission |
| UC-10 | Quarantine recalled or unusable stock | Inventory or other authorized role |
| UC-11 | View operational reports | Admin, Pharmacist, Inventory (role-filtered) |
| UC-12 | Manage users and review audit history | Admin |

## 4. Detailed use cases

### UC-01 — Sign in

**Related requirements:** FR-001–FR-004, NFR-001  
**Primary actor:** Any active user

**Preconditions:** The user has an active account. The application is available.

**Main flow:**

1. The user enters their login credentials.
2. The backend verifies the credentials and account status.
3. The system starts an authenticated session and loads the user's role.
4. The user sees the screens and actions available to that role.

**Alternate/failure flows:**

- Invalid credentials: show a generic sign-in error without revealing which value was incorrect.
- Deactivated account: deny access and show an account-status message that does not expose private administrative details.
- Session expires: require sign-in again before another protected action.
- User requests an action outside their role: reject it on the backend and leave data unchanged.

**Postconditions:** A successful sign-in is associated with the correct user and role; sign-in outcomes may be recorded according to the audit policy.

### UC-02 — Search product catalogue

**Related requirements:** FR-012–FR-019, FR-023  
**Primary actors:** Admin, Pharmacist, Inventory

**Preconditions:** The user is signed in. Catalogue/search data is available.

**Main flow:**

1. The user chooses a search mode and enters a barcode, exact name, generic name, strength/form, category, alias, or partial text.
2. The application normalizes the input according to the agreed rules.
3. For exact normalized product-name and alias keys, the backend AVL tree returns product ID(s). Barcode lookup uses a SQL Server unique index; partial-text/category lookup uses SQL queries.
4. The system retrieves current product details, price, and batch-derived saleable availability from persisted records.
5. The interface displays the matches with enough details to distinguish similar products.

**Alternate/failure flows:**

- No match: show a clear no-results state and allow the user to change the query.
- Multiple similar products: show distinguishing strength, form, and pack size; require the user to select the intended product.
- Product is inactive: show it as inactive and prevent it from being added to a new sale/order unless the configured workflow explicitly permits the action.
- Product has no saleable stock: show the product but mark it unavailable for sale/dispense.
- Search index is stale or unavailable: use the documented recovery/rebuild behavior or report a recoverable search error; do not display stale price/stock as current.

**Postconditions:** No data is changed. The AVL tree handles exact normalized keys; SQL Server handles barcode, partial-text, and category queries.

### UC-03 — Maintain a product record

**Related requirements:** FR-010–FR-019, BR-001  
**Primary actor:** A role authorized by the permissions matrix

**Preconditions:** The user is signed in and has catalogue-maintenance permission.

**Main flow:**

1. The user opens the product catalogue and chooses add or edit.
2. The user enters or updates the product's identity and descriptive fields.
3. The backend validates required fields, formats, unique product/barcode rules, and allowed values.
4. The system saves the catalogue change.
5. The search structure is updated or scheduled for rebuild from the committed database state.
6. The audit log records the sensitive change if required by policy.

**Alternate/failure flows:**

- Required or invalid field: reject the save and return field-level errors; preserve the form input when practical.
- Duplicate product code/barcode: reject the save and identify the conflicting field.
- User lacks permission: reject on the backend and make no change.
- Product is referenced by historical transactions: allow deactivation/status change when authorized; do not physically delete it.

**Postconditions:** The database remains authoritative; successful changes become searchable.

### UC-04 — Create and submit a purchase order

**Related requirements:** FR-030–FR-032  
**Primary actor:** Inventory

**Preconditions:** The Inventory user is signed in. Supplier and product records exist and are active.

**Main flow:**

1. The user selects a supplier and creates a purchase order.
2. The user adds one or more products with requested quantities and expected costs.
3. The backend validates the supplier, products, quantities, and required fields.
4. The user saves the order as a draft, then submits it when ready.
5. The system assigns an order reference and records the actor and timestamps.

**Alternate/failure flows:**

- Supplier inactive or missing: block submission and request a valid supplier.
- Product inactive or quantity invalid: reject the line and preserve other valid entries.
- User cancels a draft: mark it cancelled with a reason where required; do not create stock.
- User lacks permission: reject the request.

**Postconditions:** A submitted order can be received in full or in parts. No inventory quantity changes until goods are recorded as received.

### UC-05 — Receive delivery into batch inventory

**Related requirements:** FR-020–FR-021, FR-033–FR-035, BR-002, BR-006  
**Primary actor:** Inventory

**Preconditions:** A purchase order exists in a receivable state. The Inventory user is signed in.

**Main flow:**

1. The user opens the purchase order and starts a goods receipt.
2. The user records delivered quantities for each line and any invoice/delivery reference.
3. For each received product batch, the user records the lot number, expiry, received quantity, unit cost, and other agreed batch data.
4. The backend validates quantities, product/order relationships, batch details, and expiry/status rules.
5. The user confirms the receipt.
6. The system creates the receipt and batch records, writes stock movements, updates order status, and records the actor as one consistent operation.

**Alternate/failure flows:**

- Partial delivery: record received quantities and leave the order partially open for remaining quantities.
- Over/under delivery: record the discrepancy and require the agreed resolution/reason.
- Missing or invalid batch/expiry information: hold the affected line for correction or quarantine; do not silently create saleable stock.
- Damaged/suspect stock: receive it as quarantined or record the required disposition; prevent sale.
- Save fails: do not partially increase inventory or close the order.

**Postconditions:** Only successfully received and eligible stock contributes to saleable availability. Every stock increase has a corresponding movement.

### UC-06 — Record stock count or adjustment

**Related requirements:** FR-021–FR-028, BR-006  
**Primary actor:** Inventory

**Preconditions:** The user is signed in and has stock-adjustment permission. The product/batch exists.

**Main flow:**

1. The user selects a product or batch and enters the observed count or adjustment quantity.
2. The user records a reason, such as count correction, damage, or wastage.
3. The backend checks that the batch is valid and that the resulting quantity follows inventory rules.
4. The user confirms the adjustment.
5. The system writes a stock movement, updates/reconciles the balance, and records the actor and timestamp.

**Alternate/failure flows:**

- No reason or invalid quantity: reject and show the required fields/rules.
- Batch is expired, recalled, or quarantined: allow only permitted status/disposition adjustments; do not make it saleable by changing quantity alone.
- Concurrent change occurred: require refresh/reconfirmation or apply the documented concurrency handling; do not overwrite a newer balance silently.
- User cancels before confirmation: discard the pending adjustment; do not create a movement.

**Postconditions:** The stock ledger explains the change and current balance is consistent with the agreed calculation method.

### UC-07 — Complete an over-the-counter sale

**Related requirements:** FR-012–FR-014, FR-020–FR-028, FR-040–FR-044, BR-004–BR-007  
**Primary actor:** Pharmacist (cashier duties)

**Preconditions:** The Pharmacist is signed in. The selected product is active and has saleable stock.

**Main flow:**

1. The Pharmacist searches or scans a product and confirms its strength, form, and pack size.
2. The Pharmacist adds the product and quantity to the sale basket.
3. The system displays current price, quantity, and basket total. The backend will recalculate the final total.
4. The Pharmacist selects the cash or card as one payment method and confirms checkout.
5. The backend rechecks price and available batch stock, allocates eligible batches automatically using FEFO (earliest expiry first), and commits the sale, one payment, allocations, and stock movements atomically.
6. The system displays or prints the receipt.

**Alternate/failure flows:**

- Wrong product selected: remove the line before checkout and search again.
- Requested quantity exceeds saleable stock: block checkout and show available quantity; the user may lower quantity or cancel the line.
- Stock changes between basket and checkout: recheck, reject or request confirmation with updated availability; never oversell.
- Product/batch becomes expired, recalled, or quarantined: block allocation and require a valid batch.
- Payment fails or transaction cannot commit: leave no partial sale, payment, allocation, or stock movement.
- User cancels before final confirmation: discard the uncommitted basket.

**Postconditions:** A successful sale stores price/quantity snapshots, one payment record, batch allocation(s), and stock movement(s). A failed/cancelled sale changes none of these.

### UC-08 — Review and dispense a prescription

**Related requirements:** FR-050–FR-058, FR-020–FR-028, BR-002, BR-005, BR-009  
**Primary actor:** Pharmacist

**Preconditions:** The Pharmacist is signed in. A prescription record has been received or created.

**Main flow:**

1. The Pharmacist opens the prescription queue and selects a prescription.
2. The Pharmacist records or verifies the prescription source, patient/prescriber references where available, issue date, and each prescribed line exactly as received.
3. The system flags missing or inconsistent information; the Pharmacist reviews it and records any clarification outcome.
4. The Pharmacist marks the prescription or line ready for preparation after review.
5. The Pharmacist enters the quantity to dispense; the backend automatically allocates eligible batches using FEFO and shows the allocation for confirmation.
6. The backend verifies batch status, expiry, availability, and remaining prescribed quantity.
7. The Pharmacist confirms final check and handover according to the prototype workflow.
8. The system atomically records dispense details, batch allocation, stock movement, responsible user, and updated prescription status.

**Alternate/failure flows:**

- Prescription data is illegible, missing, expired, or inconsistent: flag for clarification; do not invent values or proceed as though resolved.
- No eligible stock: mark awaiting stock or another agreed status; retain the undispensed quantity.
- Only some stock is available: record a partial dispense and the remaining quantity separately.
- Batch is expired, recalled, or quarantined: prevent its allocation.
- Pharmacist cancels before final commit: retain the prescription as not dispensed; no stock movement is recorded.
- Duplicate submission or remaining quantity already dispensed: reject the duplicate and show the current status.
- Save fails: roll back dispense record, allocation, movement, and status update together.

**Postconditions:** A completed or partial dispense is traceable to a prescription line, product batch, quantity, user, and timestamp. The system records the workflow but does not make a clinical decision.

### UC-09 — Void or refund a sale

**Related requirements:** FR-045–FR-046, FR-021, BR-004, BR-006  
**Primary actor:** Pharmacist with permission

**Preconditions:** The original sale exists and is eligible for the requested void/refund under the project's rules.

**Main flow:**

1. The Pharmacist finds the original sale by receipt/reference.
2. The system displays its lines, quantities, totals, and prior refund/void activity.
3. The Pharmacist selects the items/amount to reverse and enters a reason.
4. The Pharmacist records the refund/payment reversal method and the disposition of returned stock.
5. The backend validates that the requested reversal does not exceed the remaining refundable amount/quantity.
6. The system records the linked refund/void and required stock movements, updates applicable statuses, and writes an audit event.

**Alternate/failure flows:**

- Sale not found or already fully reversed: reject and make no change.
- Requested quantity/amount exceeds eligible remainder: reject and show the valid remainder.
- Returned product cannot be resold: record the appropriate quarantine/damage/disposal disposition; do not add saleable quantity.
- User cancels before confirmation: discard pending refund/void.
- Failure during save: do not leave refund and inventory disposition inconsistent.

**Postconditions:** The original sale remains in history; the reversal is linked to it and does not erase the original transaction.

### UC-10 — Quarantine recalled or unusable stock

**Related requirements:** FR-020–FR-028, BR-005–BR-006  
**Primary actor:** Admin

**Preconditions:** The product/batch exists and the actor has quarantine permission.

**Main flow:**

1. The actor selects the affected product/batch and records the reason/source for quarantine or recall.
2. The backend changes the batch status and records an audit event and stock movement where applicable.
3. The system immediately excludes the batch from saleable availability and prevents new sale/dispense allocations.
4. The actor reviews remaining quantity and related stock movement history.
5. The actor records the approved follow-up disposition and closes the alert only when the action is complete.

**Alternate/failure flows:**

- Batch reference does not exist: reject the action and request a valid batch.
- Similar products exist: require explicit batch/product confirmation before applying the status.
- User lacks permission: reject with no change.
- An Admin releases non-expired quarantined stock directly or approves an existing request. Record the release and any reason supplied, and keep the quarantine event in the audit history.

**Postconditions:** The affected batch remains traceable and cannot be sold while blocked.

### UC-11 — View operational reports

**Related requirements:** FR-006, FR-070–FR-075  
**Primary actors:** Admin, Pharmacist, Inventory (role-filtered)

**Preconditions:** The user is signed in and has access to the requested report.

**Main flow:**

1. The user opens a report available to their role.
2. The user selects allowed filters, such as date range, product, category, supplier, or status.
3. The backend retrieves totals from persisted transactions and inventory records.
4. The system displays the report and, provides on-screen reports; receipt views are print-friendly and report export is not included.

**Alternate/failure flows:**

- Invalid date range/filter: show a validation message and do not run the report.
- No matching rows: show a clear empty state and distinguish no results from an error.
- User lacks permission: reject the request and avoid exposing restricted data.
- Report calculation error: show a recoverable error; do not display partial totals as complete.

**Postconditions:** Viewing a report does not change operational data. Report totals follow documented calculation rules.

### UC-12 — Manage users and review audit history

**Related requirements:** FR-003–FR-006, NFR-001, NFR-010  
**Primary actor:** Admin

**Preconditions:** The Admin is signed in.

**Main flow:**

1. The Admin opens user management or audit review.
2. For user management, the Admin creates/updates/deactivates an account and assigns one agreed role.
3. The backend validates unique account details, allowed role values, and authorization.
4. The system saves the change without deleting historical activity and records sensitive changes in the audit log.
5. For audit review, the Admin filters by user, action, date, or record and opens permitted event details.

**Alternate/failure flows:**

- Duplicate account identifier or invalid role: reject and show the field error.
- Admin attempts to remove/deactivate their last valid admin account: block the change according to the team's account-safety rule.
- User deactivation: prevent new sign-in but preserve historical transactions and audit records.
- Non-admin attempts the action: reject on the backend.

**Postconditions:** User and permission changes are traceable; existing business history remains intact.

## 5. Cross-workflow rules

- Every protected use case starts with authentication and a backend permission check.
- The backend is the authority for validation, prices, totals, status transitions, and stock availability.
- Product search may use the AVL tree for lookup, but current stock and price come from persisted data.
- Product catalogue records and stock batches remain separate throughout all workflows.
- Checkout, dispensing, receiving, refunds, and stock adjustments must not leave partially committed records.
- Any operation changing stock must write a traceable stock movement.
- Cancellation before confirmation creates no committed operational change. Reversal after commit creates a linked compensating record; it does not erase history.
- Errors should identify what the user can correct without exposing passwords, secrets, or unnecessary patient details.

## 6. Workflow status summaries

These are the canonical status values used by the database, API, and frontend.

| Record | Statuses and transitions |
|---|---|
| Purchase order | `draft` → `submitted` → `partially_received` → `received`; eligible draft/submitted orders may be `cancelled`. |
| Purchase order line | `open` → `partially_received` → `received`; an eligible line may be `cancelled`. |
| Goods receipt | `draft` → `confirmed`; an unconfirmed receipt may be `cancelled`. |
| Batch | `available`, `quarantined`, `recalled`, `expired`, `depleted`. An Admin can release a non-expired quarantined batch with an optional reason. |
| Sale | `completed`, `partially_refunded`, `refunded`, `voided`; checkout creates a completed sale directly. |
| Payment | `completed`, `reversed`; exactly one cash or card payment per completed sale. |
| Prescription | `pending_review`, `ready`, `partially_dispensed`, `dispensed`, `awaiting_stock`, `awaiting_clarification`, `cancelled`. |
| Dispense | `completed`; uncommitted/cancelled attempts create no dispense record. |
| Customer/supplier return | `completed`, `cancelled`. |
## 7. Requirement traceability

| Use case | Main requirement IDs |
|---|---|
| UC-01 Sign in | FR-001–FR-004, NFR-001 |
| UC-02 Search catalogue | FR-012–FR-019, FR-023 |
| UC-03 Maintain product | FR-010–FR-019, BR-001 |
| UC-04 Purchase order | FR-030–FR-032 |
| UC-05 Receive delivery | FR-020–FR-021, FR-033–FR-035, BR-002, BR-006 |
| UC-06 Stock adjustment | FR-021–FR-028, BR-006 |
| UC-07 OTC sale | FR-040–FR-044, BR-004–BR-007 |
| UC-08 Prescription dispense | FR-050–FR-058, BR-002, BR-005, BR-009 |
| UC-09 Refund/void | FR-045–FR-046, BR-004, BR-006 |
| UC-10 Quarantine | FR-020–FR-028, BR-005–BR-006 |
| UC-11 Reports | FR-070–FR-075 |
| UC-12 Users/audit | FR-003–FR-006, NFR-001, NFR-010 |

