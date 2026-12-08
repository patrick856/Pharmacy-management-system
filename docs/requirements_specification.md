# Pharmacy Management System — Requirements Specification

**Document status:** Project baseline  
**Project type:** College database course project  
**Version:** 1.0  
**Related document:** Project Brief and Scope

## 1. Purpose

This document defines the observable requirements for the pharmacy system prototype. It is the shared reference for frontend, backend, database design, and testing. Requirements use stable IDs so each can be linked to screens, API operations, database rules, and test cases.

**Priority key:** `M` = required for the first release; `S` = stretch if time permits. All requirements below are first-release unless marked `S`.

## 2. Users and role names

The application has exactly three roles:

- **Admin** — manages users, permissions, configuration, audit review, and system-wide reports.
- **Pharmacist** — reviews and completes prescription workflows and also performs cashier duties, including sales and payments.
- **Inventory** — manages suppliers, purchase orders, receiving, stock records, returns, and inventory reports.

The detailed action matrix will be documented separately. The backend must enforce permissions even when a frontend control is hidden.

## 3. Functional requirements

### 3.1 Authentication, users, and audit

| ID | Priority | Requirement |
|---|---|---|
| FR-001 | M | The system shall allow an authorized user to sign in with an individual account. |
| FR-002 | M | The system shall associate each active account with one of the agreed roles: Admin, Pharmacist, or Inventory. |
| FR-003 | M | Admin shall be able to create, update, deactivate, and reset access for user accounts. Deactivation shall preserve historical records. |
| FR-004 | M | The backend shall reject a protected action when the signed-in user's role lacks permission, regardless of frontend visibility. |
| FR-005 | M | The system shall record the actor, timestamp, action, affected record, and reason when a user performs a designated sensitive action. |
| FR-006 | M | Admin shall be able to view and filter audit records according to the agreed permissions matrix. |

### 3.2 Product catalogue and search

| ID | Priority | Requirement |
|---|---|---|
| FR-010 | M | The system shall store a product's unique ID, product/brand name, generic name where applicable, strength, form, pack size, manufacturer, category, barcode when present, sale price, and active status. |
| FR-011 | M | An authorized user shall be able to create, view, update, and deactivate catalogue products. Referenced products shall not be physically deleted. |
| FR-012 | M | The system shall support product lookup by exact barcode, normalized product name, generic name, strength, form, category, and agreed aliases. |
| FR-013 | M | The search result shall distinguish products with similar names by showing relevant details such as strength, form, pack size, price, and saleable availability. |
| FR-014 | M | The system shall report a clear no-match result and shall not treat a partial or approximate match as an exact match without indicating that it is partial. |
| FR-015 | M | For exact normalized product-name and alias keys, the C# backend shall use an AVL tree and return matching product ID(s). |
| FR-016 | M | The system shall keep the database as the source of truth and shall obtain current price and stock from persisted records, not from stale tree nodes. |
| FR-017 | M | The AVL tree shall maintain O(log n) exact-key lookup; the performance demonstration shall record comparisons for sorted, reverse-sorted, and randomized inputs. |
| FR-018 | M | Catalogue changes committed to the database shall be reflected in the search structure, either by an update or a documented rebuild process. |
| FR-019 | M | Partial-text and category search shall use SQL Server queries and shall not be described as AVL O(log n). Barcode search shall use a unique SQL Server index. |

### 3.3 Batch inventory

| ID | Priority | Requirement |
|---|---|---|
| FR-020 | M | The system shall track inventory by product batch, including product, lot/batch number, received date, expiry date, quantity, unit cost, and batch status. |
| FR-021 | M | The system shall maintain stock movement records for receipts, sales/dispensing, returns, adjustments, damage/wastage, and quarantine/release actions. |
| FR-022 | M | An authorized Inventory user shall be able to record a stock adjustment or count difference with a reason; the system shall record the user and time. |
| FR-023 | M | The system shall calculate or retrieve saleable availability from eligible batches and shall distinguish it from total physical stock. |
| FR-024 | M | The system shall prevent an expired, recalled, or quarantined batch from being allocated to a sale or dispense. |
| FR-025 | M | The system shall warn about low stock and batches that are expired or approaching expiry according to a configurable threshold. |
| FR-026 | M | The system shall allocate eligible stock automatically by FEFO (earliest expiry first) for sales and dispensing. |
| FR-027 | M | The system shall prevent a transaction from reducing available batch quantity below zero, including when concurrent requests occur. |
| FR-028 | M | Admin or Inventory shall be able to identify stock movements and remaining quantities for a product or batch. |

### 3.4 Suppliers and purchasing

| ID | Priority | Requirement |
|---|---|---|
| FR-030 | M | The system shall store supplier contact details and active status. |
| FR-031 | M | An authorized Inventory user shall be able to create, view, update, submit, partially receive, cancel, and close purchase orders using agreed status transitions. |
| FR-032 | M | A purchase order shall contain one or more product lines with requested quantity and expected cost. |
| FR-033 | M | The system shall record goods received against an order, including actual quantities and discrepancies. |
| FR-034 | M | Receiving stock shall create or update batch records with available lot and expiry information and corresponding stock movements. |
| FR-035 | M | The system shall support recording supplier returns and their effect on inventory and the related purchase/receipt records. |

### 3.5 Point of sale and refunds

| ID | Priority | Requirement |
|---|---|---|
| FR-040 | M | A Pharmacist shall be able to create a sale containing one or more product lines and quantities. |
| FR-041 | M | Each sale line shall preserve the product description, quantity, unit price, and line total used at the time of sale. Tax and discount calculation are not part of the first release. |
| FR-042 | M | The system shall record exactly one cash or card payment method per sale and shall calculate the total on the backend. |
| FR-043 | M | Checkout shall directly commit the sale, one payment, FEFO batch allocation(s), and stock movement(s) atomically after rechecking saleable stock. If any required step fails, the transaction shall not be partially committed. |
| FR-044 | M | The system shall provide a receipt view or printable receipt and record receipt reprints where required by the team’s audit policy. |
| FR-045 | M | An Admin or Pharmacist shall be able to void or refund an eligible sale by linking the action to the original transaction and recording a reason. |
| FR-046 | M | Returned goods shall not automatically become saleable stock; a permitted stock disposition shall be explicitly recorded. |

### 3.6 Prescription intake and dispensing

| ID | Priority | Requirement |
|---|---|---|
| FR-050 | M | A Pharmacist shall be able to create a prescription record with a patient reference and status. The API accepts prescriber, issue date, and source metadata when provided. |
| FR-051 | M | The prescription form records one or more catalogue products with prescribed quantities and optional notes. Each line has a workflow status. |
| FR-052 | M | The system shall support statuses for review, ready/preparation, partial dispense, completed dispense, awaiting stock/clarification, and cancellation, using one agreed status vocabulary. |
| FR-053 | M | The system shall require pharmacist review before a prescription line is marked dispensed. |
| FR-054 | M | The system shall record dispensed quantity separately from prescribed quantity and support partial dispensing with remaining quantity/status. |
| FR-055 | M | A completed dispense shall record the date/time, responsible user, product batch allocation, and quantity dispensed. |
| FR-056 | M | The system shall prevent duplicate completion of the same remaining prescription quantity and shall retain an audit history for amendments and cancellation. |
| FR-057 | M | The system shall flag missing or inconsistent prescription data for pharmacist attention and shall not invent missing directions or clinical information. |
| FR-058 | M | The software shall not diagnose, prescribe, calculate doses, or automatically decide clinical appropriateness. |

### 3.7 Customer/patient data

| ID | Priority | Requirement |
|---|---|---|
| FR-060 | M | The system shall support a sale without requiring creation of a patient profile. |
| FR-061 | M | Patient/contact information shall be limited to fields required for the prototype workflows and shall be visible only to roles permitted by the matrix. |
| FR-062 | M | Development and demonstration data shall be fictional. |

### 3.8 Reports

| ID | Priority | Requirement |
|---|---|---|
| FR-070 | M | The system shall provide sales totals by agreed date range, product/category, and payment method. |
| FR-071 | M | The system shall provide current stock, low-stock, near-expiry, expired, quarantined, and recalled batch reports. |
| FR-072 | M | The system shall provide purchase-order/receiving summaries and prescription workflow queues. |
| FR-073 | M | The system shall provide a report of refunds, voids, adjustments, wastage, and other selected sensitive stock actions. |
| FR-074 | M | Report totals shall be derived from persisted records and shall reconcile with their underlying transactions according to documented rules. |
| FR-075 | M | Reports shall be restricted by role and shall not expose unnecessary patient or prescription details. |

## 4. Business rules and data integrity requirements

| ID | Requirement |
|---|---|
| BR-001 | A product catalogue record and its stock batch records are separate entities. |
| BR-002 | A batch belongs to one product; stock transactions reference the batch or batches affected. |
| BR-003 | A product or batch referenced by historical transactions shall be deactivated or status-changed rather than physically deleted. |
| BR-004 | Sale price and cost values used in a completed transaction shall be preserved as transaction snapshots. |
| BR-005 | Saleable availability excludes expired, recalled, quarantined, and depleted batches. |
| BR-006 | Stock changes must have a corresponding stock movement and responsible user where applicable. |
| BR-007 | Database constraints and backend validation shall jointly protect referential integrity, uniqueness, valid status values, and quantity rules. |
| BR-008 | A status change shall follow an allowed transition; invalid transitions shall be rejected with a clear error. |
| BR-009 | A prescription's requested quantity and dispensed quantity shall be stored separately. |
| BR-010 | Time-sensitive records shall use a consistent date/time format selected by the team; API timestamps shall include timezone information. |

## 5. Non-functional requirements

| ID | Area | Requirement |
|---|---|---|
| NFR-001 | Security | Protected actions shall be authorized by the backend using the signed-in user's role. |
| NFR-002 | Privacy | Only fictional personal and health data shall be used in development, screenshots, and demonstrations. |
| NFR-003 | Integrity | Multi-record operations such as checkout and dispense shall use database transactions so records cannot be left partially updated. |
| NFR-004 | Consistency | Frontend, backend, and database shall use the same documented entity names, status values, field meanings, date conventions, and money rules. |
| NFR-005 | Usability | Data-driven screens shall provide clear loading, empty, success, and error states; errors shall identify the issue without exposing internal secrets. |
| NFR-006 | Reliability | The project shall document how to create/reset the demo database and restore the agreed seed data. |
| NFR-007 | Maintainability | Database changes shall be versioned as migrations; project setup and run steps shall be documented. |
| NFR-008 | Performance | The AVL tree demonstration shall report dataset size and search comparisons/time for representative inputs. The team shall avoid promising a specific time bound without measurement and a defined environment. |
| NFR-009 | Accessibility | Forms and actions shall have readable labels, keyboard-operable controls, and visible validation feedback. |
| NFR-010 | Auditability | Sensitive actions shall be attributable to a user and timestamp and, where appropriate, a reason. |

## 6. Shared API and UI behavior requirements

- The frontend shall call the backend through the agreed API contract and shall not access the database directly.
- The backend shall recalculate totals and verify prices, permissions, status transitions, and stock availability instead of trusting browser-submitted values.
- API field names and types shall match the agreed API contract. The frontend and backend shall not invent separate representations of the same data.
- Error responses shall follow one common shape and include field-level details for validation errors where appropriate.
- UI controls shall reflect role permissions, but server-side authorization remains mandatory.
- Forms shall preserve entered values after a recoverable validation error where practical and show which fields need correction.

## 7. Acceptance criteria and traceability

A requirement is accepted when its expected behavior can be demonstrated and a test result is recorded. At minimum, the test plan shall include:

| Related IDs | Acceptance scenario |
|---|---|
| FR-004, NFR-001 | A user without permission attempts a protected backend action; the request is rejected and no data changes. |
| FR-012–FR-019, NFR-008 | Exact and partial searches return correct results; the AVL tree comparison demonstration accurately reports its data structure and complexity. |
| FR-020–FR-028, BR-005 | Expired, recalled, or quarantined stock is excluded from saleable availability and cannot be sold. |
| FR-033–FR-034 | Receiving a delivery creates the expected batch and stock movement, including recorded discrepancies. |
| FR-043, NFR-003 | A forced failure during checkout leaves no partial sale, payment, allocation, or stock update. |
| FR-045–FR-046 | A refund links to the original sale, records a reason, and records the returned stock disposition. |
| FR-050–FR-058 | Prescription review and partial dispense preserve requested and dispensed quantities and reject duplicate completion. |
| FR-005–FR-006, NFR-010 | A sensitive action appears in the audit log with correct actor, time, record, and reason. |
| FR-070–FR-075 | Report totals and role visibility match the underlying records and permissions. |

Maintain a traceability table in the test plan: **requirement ID → UI screen → API operation → database table/rule → test ID → result**.

## 8. Implementation baseline

- Frontend: React 19.3, TypeScript, Vite. Backend: ASP.NET Core Web API on .NET 10 LTS, C# 14. Database: Microsoft SQL Server 2025 using EF Core 10 migrations.
- Authentication uses secure cookie sessions and backend role-based authorization. The browser never connects directly to SQL Server.
- The backend AVL tree indexes normalized exact product-name and alias keys. Barcode lookup uses a unique index; partial/category search uses SQL Server queries.
- Currency is EGP; money is `DECIMAL(12,2)`; quantities are `DECIMAL(12,3)`. API dates use `YYYY-MM-DD`; timestamps are ISO 8601 UTC and display in Africa/Cairo time.
- Product categories are `medicine`, `medical_supply`, and `personal_care`; prescription class is `prescription_only`, `OTC`, or `not_applicable`.
- Batch balance is stored and updated transactionally with the movement ledger. Medicine batches require expiry dates; non-medicine expiry may be null. Batch uniqueness is product + supplier + lot number + expiry date.
- Payments are one cash or card method per sale. Checkout is direct and atomic; tax, discounts, split tender, and report export are excluded. Receipts are print-friendly.
- FEFO allocation is automatic. Both customer and supplier returns, recall/quarantine controls, partial receiving, and partial dispensing are included. Any Admin can release a non-expired quarantined batch with an optional reason.
- Admin can read patient names and prescription details in the queue. Prescription reports provide aggregate counts. Permissions are role-based without per-user record ownership.
