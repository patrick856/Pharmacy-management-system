# Pharmacy Management System — Project Brief and Scope

**Document status:** Project baseline  
**Project type:** College database course project  
**Version:** 1.0

## 1. Project overview

The team will design and build a pharmacy management system prototype that supports common community-pharmacy operations. It will manage a medicine catalogue, batch-level inventory, purchasing, point-of-sale transactions, prescription records and dispensing status, user permissions, and operational reports.

The project’s data-structures focus is medicine search using a AVL tree. The tree will help locate catalogue records by an agreed search key. The database remains the permanent source of truth for product, price, stock, and transaction data.

## 2. Problem statement

A pharmacy needs to keep product information, stock quantities, batch expiry dates, sales, prescriptions, supplier orders, and staff actions organized and connected. If these records are handled separately or updated inconsistently, staff may have difficulty finding products, knowing which stock can be sold, reconciling transactions, or understanding who made a change.

This project will demonstrate how a database-backed application can bring those records together and enforce consistent workflows and data integrity.

## 3. Project goals

The system should:

1. Let staff search the medicine/product catalogue by name, generic name, barcode, strength, form, and category.
2. Demonstrate AVL search, which keeps exact-key lookup O(log n), and report comparison counts on representative datasets.
3. Track stock by product batch, including lot number, expiry date, quantity, and batch status.
4. Support stock receiving, movements, adjustments, and low/near-expiry alerts.
5. Record sales, payments, refunds, and the stock batches used for each transaction.
6. Record prescriptions and their review/dispensing workflow without making clinical decisions.
7. Support supplier records, purchase orders, and goods receiving.
8. Restrict actions by the agreed roles and retain an audit trail for sensitive changes.
9. Provide basic operational and sales reports using consistent data.

## 4. Users and roles

The prototype has exactly three application roles:

| Role | Main purpose |
|---|---|
| **Admin** | Manage user accounts and permissions, system configuration, audit review, and system-wide reports. |
| **Pharmacist** | Review and complete prescription workflows, document relevant interventions, and perform cashier duties such as sales, payments, and receipts. |
| **Inventory** | Manage suppliers, purchase orders, deliveries, stock counts, batch/expiry records, returns, and inventory reports. |

Screen and action permissions follow the Role and Permissions Matrix: Admin manages accounts/configuration and views permitted summaries; Pharmacist handles prescriptions and cashier duties; Inventory handles catalogue, suppliers, purchasing, and stock. The backend enforces these permissions.

## 5. Project scope

### Included in the first release

- Product catalogue with product details, aliases, barcode, price, status, and search.
- AVL-based exact catalogue lookup demonstration; barcode and partial searches use SQL Server queries/indexes.
- Batch/lot inventory with expiry and saleable/quarantined/recalled status.
- Stock movement history, receiving, adjustments, and low-stock/expiry alerts.
- Supplier records, purchase orders, and delivery receiving.
- Point of sale with sale lines, one cash or card payment per sale, printable receipts, FEFO batch allocation, and linked stock deduction. Tax, discounts, and split tender are excluded.
- Customer refunds/returns and supplier returns, each linked to their source records and stock disposition; recall/quarantine handling with Admin-approved release.
- Prescription record capture, pharmacist review status, dispensing status, partial dispense tracking, and batch allocation.
- User login, three-role permissions, and audit records for sensitive actions.
- Basic sales, inventory, purchasing, prescription-work-queue, and audit reports.
- Fictional demo data and setup instructions.

### Out of scope for the first release

- Giving medical advice, diagnosing, prescribing, selecting doses, or automatically approving clinical decisions.
- Connecting to external electronic-prescription, insurance, payment-gateway/terminal, government, supplier, or accounting services.
- Real patient/customer data or use in an operating pharmacy.
- Multi-branch inventory transfers, online ordering, delivery management, loyalty programs, and customer portals.
- Jurisdiction-specific legal compliance certification.
- Advanced forecasting or machine-learning recommendations.

These items may be discussed as future enhancements, but should not be treated as completed features unless the team formally revises scope.

## 6. Project boundaries and assumptions

- This is an educational prototype for demonstrating database design, application workflows, and search data structures.
- All people, prescriptions, suppliers, and transactions used in development and demos will be fictional.
- A product catalogue entry and a stock batch are separate records. Search identifies a product; available quantity is obtained from batch/inventory data.
- The backend and database are responsible for validating permissions, stock changes, prices, and workflow transitions. The frontend may provide helpful validation and feedback but cannot be the only enforcement layer.
- Sale, payment, batch allocation, and stock movement must be committed together or rolled back together.
- The system uses EGP, SQL Server, DECIMAL(12,2) for money, DECIMAL(12,3) for quantities, API dates in YYYY-MM-DD, UTC timestamps, and the naming conventions defined in the architecture and data dictionary documents.
- The AVL tree is an in-memory exact-key search structure, not a replacement for the persistent database. Its height-balanced structure provides O(log n) lookup. Barcode and partial/category search use SQL Server.

## 7. Success criteria

The project is successful when the team can demonstrate that:

- Each of the three roles can sign in and is limited to its permitted actions.
- A user can find a product and see its identifying details and current saleable availability.
- The AVL tree returns correct product matches, and the team can explain its measured or theoretical complexity.
- Expired, recalled, or quarantined batches cannot be sold or dispensed.
- Receiving stock and completing sales update the inventory ledger correctly.
- A sale cannot be committed without its related stock movement and payment record being handled consistently.
- Prescription lines can be tracked through review, partial/full dispensing, and cancellation states.
- Sensitive changes can be traced to a user and timestamp.
- Reports agree with the underlying transaction and inventory records.
- A teammate can follow the setup guide and run the prototype using fictional data.

## 8. Key project deliverables

- Requirements specification and use-case/workflow descriptions.
- Role and permissions matrix.
- ER diagram, relational schema, and data dictionary.
- API contract and UI/UX specification.
- Implemented frontend, backend, and database with migrations and demo data.
- AVL tree implementation and search demonstration.
- Test plan and recorded test results.
- README/setup guide, user guide, and final presentation/report.

## 9. Implementation baseline

- Frontend: React 19.3 with TypeScript and Vite; responsive browser-based UI for desktop, tablet, and mobile.
- Backend: C# and ASP.NET Core Web API on .NET 10 LTS, using EF Core 10 migrations.
- Database: Microsoft SQL Server 2025. The backend uses secure cookie sessions and role-based authorization.
- Search: AVL tree for normalized exact product-name and alias keys; SQL Server unique index for barcodes; SQL queries for partial-text/category searches.
- Shared formats: database `snake_case`, API `camelCase`, IDs as API strings, EGP, money `DECIMAL(12,2)`, quantity `DECIMAL(12,3)`, API dates `YYYY-MM-DD`, UTC timestamps displayed in Africa/Cairo time.
- Inventory: batch balance stored and changed transactionally with a movement ledger; medicine expiry required, non-medicine expiry optional; FEFO allocation automatic.
- Payments and sales: direct atomic checkout, one cash or card payment per sale, no split tender, tax, or discounts. Receipts are print-friendly; report export is not included.
- Both customer and supplier returns are included. Partial receiving and partial dispensing are supported. Development data is fictional and integrations are excluded.