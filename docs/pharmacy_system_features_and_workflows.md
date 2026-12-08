# Pharmacy Management System — Feature and Workflow Specification

## 1. Purpose and scope

This document describes the features and day-to-day workflows of a community pharmacy management system. It is intended as a database-course project specification: it covers the operational needs of a real pharmacy while distinguishing a classroom prototype from a production system.

The system should help staff find products, manage stock by batch and expiry, process sales and prescriptions, purchase from suppliers, handle returns, protect customer information, and produce useful reports. It should support safe, traceable work; it must not make clinical decisions or replace a pharmacist’s professional review.


## 2. Users and permissions

| Role | Typical access |
|---|---|
| Admin | Manage accounts, role permissions, configuration, backups, audit review, and system-wide reports |
| Pharmacist (also handles cashier duties) | Review prescriptions, approve/complete dispensing, document interventions, manage clinical exceptions, process sales/payments, and issue receipts |
| Inventory | Manage suppliers, purchase orders, receiving, stock counts, returns, batch and expiry handling, and inventory reports |

Use least-privilege access. Require individual accounts; do not share staff logins. Sensitive actions such as voiding a sale, changing stock, or overriding a workflow check should record who did it, when, and why.

## 3. Main feature areas

### 3.1 Medicine and product catalogue

Maintain a canonical record for each saleable product, including:

- Internal product ID and optional barcode/GTIN.
- Brand/product name and generic/active ingredient name where applicable.
- Strength, dosage form, pack size, unit of measure, and manufacturer.
- Product category (medicine, medical supply, personal care, etc.).
- Prescription/OTC classification as configured for the jurisdiction.
- Sale price, unit cost, and current status. Tax calculation is outside the first release.
- Storage notes, status (active/discontinued), and optional substitute/reference links.
- Searchable aliases, spelling variants, and local names.

A product is not the same as a stock batch. The catalogue describes what the item is; each batch describes the specific stock received, its expiry, and its quantity.

### 3.2 Medicine search (project's data-structures feature)

The search screen supports exact barcode, brand name, generic name, strength, dosage form, category, aliases, and clearly labeled partial-text search. Results show brand/generic name, strength, form, pack size, current price, and saleable availability.

The C# backend maintains an AVL tree keyed by normalized exact catalogue names and aliases. Each key maps to one or more product IDs. Exact-key tree lookup is O(log n) because the tree is self-balancing. Barcode lookup uses the database's unique barcode index. Partial-text and category searches use database queries and are not described as AVL O(log n).

The database remains the persistent source of truth. The AVL index is rebuilt from active catalogue records at startup and updated after catalogue transactions commit. Search returns product IDs; the backend then retrieves current price and availability from SQL Server. Stock and price are never treated as tree data.

Demonstrate the AVL tree using sorted, reverse-sorted, and randomized product keys. Record dataset size and comparison counts.
### 3.3 Batch-level inventory

Track stock at the batch/lot level, not only as one quantity per product. Each batch should include:

- Product, supplier/source, batch or lot number, received date, and expiry date.
- Quantity received, quantity currently available, and unit cost.
- Batch status (available, quarantined, recalled, expired, depleted).
- Optional serial/package identifier if the project models item-level traceability.

Inventory features:

- Receive stock against a purchase order and record discrepancies.
- Allocate sales to specific batches using earliest-expiry-first (FEFO) where appropriate.
- Warn about low stock, near-expiry stock, expired stock, and recalled/quarantined stock.
- Prevent sale of stock marked expired, recalled, or quarantined.
- Record stock adjustments, damage, wastage, transfers, and physical counts with reason and user.
- Maintain a stock movement ledger so every quantity change can be explained.
- Support reorder thresholds and suggested purchase quantities.

Do not calculate availability from a manually overwritten number alone. Derive or reconcile it from received stock, sales, returns, adjustments, and transfers, with transactions protecting concurrent updates.

### 3.4 Customer and patient records

Keep customer/contact records separate from clinical and prescription information. Store only information the workflow actually needs, such as:

- Customer ID, name, contact details, and preferred communication method (optional).
- Patient profile details only when needed for prescription processing, such as date of birth or a guardian relationship.
- Consent/preferences and the source/date of recorded information where applicable.
- Minimal notes required for pharmacy operations, with access limited to appropriate staff.

The system should allow a walk-in sale without forcing staff to create a patient profile. Avoid collecting sensitive health information for ordinary retail purchases. Provide correction and retention processes in line with local requirements.

### 3.5 Prescription intake and dispensing

A prescription record can include the patient, prescriber, issue date, prescription reference, source (paper/electronic), attached document or scan reference, and status. Each prescription line should capture the prescribed product/ingredient, directions exactly as received, quantity, repeats/refills if applicable, and line status.

Suggested workflow:

1. **Receive:** Staff create a prescription record and record its source and date. Attach or reference a scan where the local process permits.
2. **Enter:** Record each prescribed line faithfully. Flag missing, illegible, expired, or inconsistent information for pharmacist review rather than guessing.
3. **Review:** A pharmacist reviews the prescription and relevant information, confirms the intended item and quantity, and records any clarification/contact with the prescriber. The software should not independently diagnose or prescribe.
4. **Prepare:** Select eligible product stock by batch, check availability, and reserve it while preparation is in progress.
5. **Final check:** A pharmacist records the required final verification before the prescription is marked dispensed/handed over, according to the configured workflow.
6. **Complete:** Record the dispensed quantity, batch allocation, date/time, responsible staff, and any permitted partial-fill or balance status.
7. **Close or follow up:** Mark completed, partially dispensed, awaiting stock, cancelled, or rejected. Preserve a reason and audit history for changes.

The system should keep prescribed quantity and dispensed quantity distinct. It should prevent accidental duplicate completion, preserve amendments, and support a documented cancellation/ reversal workflow.

### 3.6 Point of sale and payments

A sale consists of one or more sale lines and one completed payment record. Support:

- Scan/search and add products to a basket.
- Quantity, current unit price, and line total.
- Cash or card as the single payment method for a sale; split tender is not included.
- A print-friendly receipt with a reprint action.
- Voids and customer refunds/returns linked to the original sale, with reason and stock disposition.

Tax and discounts are outside the first release. The backend calculates the total from current product prices and quantities. Checkout automatically allocates eligible batches using FEFO, rechecks availability, and commits the sale, payment, allocations, and stock movements as one transaction. Failed checkout leaves no partial records or stock changes.
### 3.7 Suppliers and purchasing

Maintain supplier contact and account details, product/supplier references, lead time, and active status. Purchasing features:

- Create purchase orders with products, quantities, expected cost, and expected delivery date.
- Submit, approve, partially receive, or cancel orders using status transitions.
- Record invoices/delivery references and compare ordered versus received quantities.
- Create batch records at receiving time, including lot and expiry where provided.
- Record supplier returns and credit notes.
- View purchase history, current outstanding orders, and supplier performance.

### 3.8 Returns, recalls, and quality events

Support both customer returns and supplier returns through separate workflows. A customer return links to the original sale and records a refund reason and stock disposition. Returned items enter quarantine by default and do not automatically become saleable stock. Supplier returns link to the supplier and batch and decrease eligible stock.

Inventory can quarantine recalled, damaged, or suspect batches and block them from sale/dispense. Releasing a quarantined batch requires an Inventory release request and Admin approval, with both actors, timestamps, and the reason recorded. Preserve an incident/audit history for every status change.
### 3.9 Alerts and work queues

Provide operational alerts for:

- Low/out-of-stock items and open purchase orders.
- Near-expiry, expired, recalled, and quarantined batches.
- Prescriptions waiting for review, stock, clarification, or pickup.
- Failed or incomplete sales, refunds awaiting authorization, and overdue tasks.

Alerts should have clear severity, status, owner, and resolution history. Avoid presenting automated alerts as medical advice.

### 3.10 Reports and dashboard

Role-appropriate reports can include:

- Sales totals by date, product, category, and payment type.
- Gross margin using recorded purchase costs (clearly define the costing method).
- Current stock and stock valuation.
- Low-stock, expired, near-expiry, and recalled stock lists.
- Purchase order and supplier summaries.
- Prescription workload/status and partial-fill follow-up list.
- Returns, adjustments, wastage, and sale refunds.
- User activity/audit report.

Reports must use consistent date ranges, include filters, and distinguish zero from missing data. Financial totals should reconcile to sale and refund records.

### 3.11 Security, audit, and reliability

- Login, role-based permissions, session timeout, and password reset process.
- Audit log for sign-in events and sensitive create/update/delete/override actions.
- Prefer soft-deactivation for catalogue and user records instead of destructive deletion when history refers to them.
- Encrypt network traffic and protect stored sensitive data in a real deployment.
- Automatic backups, restore procedure, and tested recovery plan.
- Input validation, duplicate prevention, database constraints, and safe error handling.
- Do not expose prescription or customer details to unauthorized roles or in logs/reports unnecessarily.

### 3.12 Optional integrations and later enhancements

These are useful in a full product but can be outside a college prototype:

- Electronic prescriptions, insurers/claims, payment terminal, accounting, and barcode label/receipt printers.
- SMS/email pickup notifications with consent and privacy controls.
- Multiple branches, inter-branch transfers, and centralized reporting.
- Supplier ordering APIs, product catalog feeds, and jurisdiction-specific drug/product identifiers.
- Loyalty program, delivery, online ordering, and customer portal.

Integrations require country-specific standards, credentials, contracts, and testing; they should not be implied by a local demo.

## 4. Core workflows at a glance

### Sell an over-the-counter item

Search/scan product → confirm correct strength/form and price → check available, saleable batch → add to basket → take payment → commit sale and stock movement → issue receipt.

### Dispense a prescription

Receive and record prescription → pharmacist review/clarification → prepare and reserve batch stock → final check → record dispense and handover → close prescription or track partial balance.

### Receive a delivery

Open purchase order → verify delivered items and quantities → record supplier/invoice → create batch and expiry records → accept or quarantine discrepancies → update stock ledger and close/partially close order.

### Handle a recall

Record affected product/batch → quarantine and block sale → locate on-hand stock and related movements → record supplier/regulatory instructions and actions taken → close only when authorized.

## 5. Suggested database model

A normalized relational schema could include these tables (names are suggestions):

| Table | Purpose / key relationships |
|---|---|
| `Product` | Product catalogue; unique product code/barcode where present |
| `ProductAlias` | Alternate searchable names; many aliases per product |
| `Ingredient` / `ProductIngredient` | Optional generic ingredient relationships |
| `Batch` | Product-specific lot, expiry, cost, status, and available quantity |
| `StockMovement` | Immutable record of receipt, sale, return, transfer, adjustment, quarantine, etc. |
| `Customer` | Minimal customer/contact profile |
| `Patient` | Optional patient profile, separate from customer/account payer |
| `Prescriber` | Prescriber/contact reference where needed |
| `Prescription` | Prescription header, patient, source, dates, status |
| `PrescriptionLine` | Requested item/directions/quantity and dispense status |
| `Dispense` / `DispenseLine` | Completed or partial dispensing and batch allocations |
| `Sale` / `SaleLine` | Checkout header and purchased products |
| `Payment` | One or more tender records per sale |
| `Return` / `ReturnLine` | Refund/exchange linked to original sale and stock disposition |
| `Supplier` | Supplier details |
| `PurchaseOrder` / `PurchaseOrderLine` | Order headers and requested items |
| `GoodsReceipt` / `GoodsReceiptLine` | Actual received quantities, batch details, discrepancies |
| `User` / `Role` / `UserRole` | Authentication and authorization |
| `AuditLog` | Sensitive actions, actor, timestamp, entity, action, reason |

Use primary keys, foreign keys, unique constraints, check constraints (for example nonnegative quantities where applicable), and indexes on common lookup/join fields. Store timestamps consistently. Avoid placing multiple products in one delimited text field; represent repeated items as line records.

For inventory, a robust design treats `StockMovement` as the ledger and either calculates balances from movements or stores a current balance that is updated transactionally and periodically reconciled. If storing both, define exactly which is authoritative and how reconciliation detects drift.

## 6. Data integrity rules worth demonstrating

- A sale line must reference an existing product; a dispense line must reference a prescription line when appropriate.
- A batch belongs to exactly one product; a batch cannot be selected if expired, recalled, or quarantined.
- Product price and cost history should not rewrite old sale totals; store the price/cost snapshot used on each transaction line.
- Do not physically delete products, batches, users, or prescriptions that are referenced by historical records; deactivate or cancel them with a reason.
- Do not mark a prescription line dispensed until the dispense transaction commits.
- Prevent over-selling a batch using a transaction/locking strategy when two users check out at once.
- Keep changes to prescription content and stock quantities attributable to a user and timestamp.

## 7. Practical project plan

### Recommended first release

1. Product catalogue with barcode/name search and the AVL tree demonstration.
2. Batch inventory with expiry dates, stock movements, and low-stock alerts.
3. Supplier, purchase order, and goods receiving workflow.
4. Point of sale, payments, receipts, refunds, and sale-linked stock deduction.
5. Prescription capture and pharmacist review/dispense status workflow using fictional data.
6. Users/roles, audit log, and basic reports.

### Stretch goals

Multi-branch transfers, recall handling, electronic prescription interfaces, customer notifications, and advanced analytics.

### Suggested team deliverables

- Use-case diagram and workflow descriptions.
- ER diagram and data dictionary.
- Relational schema with keys, constraints, and indexes.
- Search algorithm comparison (AVL tree versus AVL tree/database index).
- UI screens for catalogue, batch stock, sale, purchase receiving, and prescription queue.
- Test scenarios for expired stock blocking, concurrent stock decrement, partial prescription, refunds, and audit trail.

## 8. Safety and production boundary

A classroom application can demonstrate recordkeeping and workflow controls, but it should not be used for patient care. It will not automatically determine whether a medicine is clinically appropriate, calculate a dose, substitute a medicine, or guarantee legal compliance. Those decisions require qualified professionals, validated data, and the rules applicable to the pharmacy’s jurisdiction.

## 9. References

These sources informed the high-level workflow and safety sections. The FDA and ONC material describes U.S.-specific requirements and is included as an example of why local configuration and legal review are needed; it is not a statement of Egyptian law.

- World Health Organization, [Joint FIP/WHO guidelines on good pharmacy practice](https://qualityhealthservices.who.int/quality-toolkit/qt-catalog-item/joint-fip-who-guidelines-on-good-pharmacy-practice-standards-for-quality-of-pharmacy-services-annex-8).
- World Health Organization, [Medication safety in high-risk situations](https://www.who.int/initiatives/medication-without-harm/medication-safety-in-high-risk-situations).
- U.S. Food and Drug Administration, [Pharmacists: Utilize DSCSA Requirements to Protect Your Patients](https://www.fda.gov/drugs/drug-supply-chain-security-act-dscsa/pharmacists-utilize-dscsa-requirements-protect-your-patients).
- U.S. Office of the National Coordinator for Health Information Technology, [Electronic prescribing](https://healthit.gov/test-method/electronic-prescribing/).

