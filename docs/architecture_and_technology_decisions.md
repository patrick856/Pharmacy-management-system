# Pharmacy Management System — Architecture and Technology Decisions

**Document status:** Project baseline  
**Project type:** College database course project  
**Version:** 1.0

## 1. System architecture

The project uses a browser-based React frontend, an ASP.NET Core Web API backend, and a Microsoft SQL Server relational database. The frontend communicates only with the backend over the versioned JSON API. The backend owns authentication, authorization, business rules, transaction handling, and data access.

```mermaid
flowchart TD
    UI["React web client"] --> API["ASP.NET Core Web API"]
    API --> APP["Application services and AVL search"]
    APP --> DATA["EF Core and migrations"]
    DATA --> DB["SQL Server 2025"]
```

The AVL index runs in the C# backend. It is rebuilt from active catalogue and alias data at application startup and updated after successful catalogue changes. SQL Server remains the persistent source of truth for products, prices, batches, stock movements, sales, prescriptions, and users. Search returns product IDs from the AVL tree and retrieves current price and availability from the database.

The first release is a single-instance application. Multi-instance cache synchronization, external services, and cloud deployment are outside the project scope.

## 2. Selected technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19.3 with TypeScript and Vite |
| Styling | CSS Modules and shared CSS variables; no required component framework |
| Backend | C# with ASP.NET Core Web API on .NET 10 LTS |
| Data access | Entity Framework Core 10 LTS with code-first migrations |
| Database | Microsoft SQL Server 2025 |
| Authentication | ASP.NET Core Identity with secure cookie sessions and role-based authorization |
| Search structure | AVL tree implemented in C# for exact normalized catalogue-key search |
| Frontend tests | Vitest and React Testing Library |
| Backend tests | xUnit |
| Version control | Git repository organized as a monorepo |

Use the latest security patch within each selected release line and commit frontend lockfiles. Keep .NET SDK and package versions pinned for repeatable builds.

## 3. Application boundaries

### Frontend

- Renders pages and forms, collects input, and calls `/api/v1` endpoints.
- Displays role-appropriate navigation, loading/empty/error/success states, and validation feedback.
- Uses TypeScript interfaces generated or maintained from the API contract.
- Does not connect to SQL Server, decide permissions, calculate authoritative totals, or make stock changes directly.

### Backend

- Exposes REST/JSON endpoints and enforces authentication and role permissions on every protected operation.
- Validates requests, calculates totals, chooses eligible stock by FEFO, and owns workflow transitions.
- Uses application services for sale, dispense, receiving, returns, adjustments, and search-index refresh.
- Uses EF Core for persistence and SQL Server transactions for atomic operations.

### Database

- Stores normalized relational records and enforces keys, foreign keys, uniqueness, check constraints, and indexes.
- Uses migrations for schema changes and seed scripts for fictional demonstration data.
- Stores money as `DECIMAL(12,2)` and stock quantities as `DECIMAL(12,3)`.
- Stores timestamps in UTC using SQL Server `datetime2`; the UI displays them in Africa/Cairo time.

## 4. Search and AVL behavior

- Normalize exact search keys consistently: Unicode normalize, trim, collapse internal whitespace, and case-fold using one documented culture-independent rule.
- Index the normalized product name plus strength and dosage form; index generic names and approved aliases as additional keys that point to one or more product IDs.
- Use a balanced AVL tree so exact-key lookup is O(log n) in the number of indexed keys. Duplicate keys map to a list of product IDs and are displayed as distinct products.
- Search by barcode uses SQL Server's unique barcode index. Search by category or partial text uses database queries and is not described as AVL O(log n).
- The tree contains catalogue keys and product IDs only. It never contains authoritative prices or stock balances.
- Rebuild the tree from committed database records at startup. After a product/alias transaction commits, update the tree; if an update fails, rebuild it and report a recoverable search-index error rather than showing stale data.
- Demonstrate the AVL behavior with sorted, reverse-sorted, and randomized datasets; report comparisons and dataset size.

## 5. Application and data conventions

- Database identifiers use `BIGINT IDENTITY`; API serializes IDs as strings.
- Database names use `snake_case`; API JSON uses `camelCase`; UI labels use readable English sentence case.
- Currency is EGP. Money uses two decimal places. Quantities use three decimal places and every quantity is associated with its stored unit of measure.
- API dates use `YYYY-MM-DD`; timestamps use ISO 8601 UTC. The UI formats timestamps for Africa/Cairo.
- Product categories are `medicine`, `medical_supply`, and `personal_care`.
- `prescription_class` values are `prescription_only`, `OTC`, and `not_applicable`.
- Expiry date is required for medicine batches and may be null for non-medicine batches.
- A batch is unique by product, supplier, lot number, and expiry date. When supplier is unknown, it is treated as a single null value for uniqueness.
- Store `quantity_available` on each batch and update it in the same SQL transaction as each stock movement. Reconcile balances against the immutable movement ledger.
- Sale checkout accepts cash or card as one payment method per sale. There is no split tender, sale tax, or discount in the first release. `grand_total` is the sum of sale line totals.
- Checkout, receipt confirmation, dispensing, return, and stock-adjustment operations are atomic and idempotent where the API defines an idempotency key.

## 6. Roles and workflow rules

- **Admin:** manages users, role assignments, system configuration, audit review, and system-wide aggregate reports. Admin has read-only access to patient names and prescription details in the queue.
- **Pharmacist:** searches the catalogue, handles prescription review and dispensing, performs cashier duties, and processes customer refunds/returns.
- **Inventory:** maintains the product catalogue, suppliers, purchase orders, goods receiving, batches, stock counts/adjustments, quarantine, supplier returns, and inventory reports.
- Permissions are role-based. There is no per-user record ownership rule.
- Admin can quarantine a batch and release it immediately if it has not expired. The system records the actor and timestamp, plus the reason if supplied for a release.
- Eligible stock is allocated automatically by FEFO (earliest expiry first). Users may not select a blocked batch or override FEFO in the first release.
- Both customer returns and supplier returns are included. Returned customer items enter quarantine unless explicitly recorded as eligible for restock under the configured workflow.
- Partial receiving and partial dispensing are supported.

## 7. UI and deployment scope

- The application is a responsive web app for current evergreen browsers; no native mobile/desktop platform is required.
- Layouts support desktop, tablet, and mobile widths, with desktop prioritized for pharmacy-counter workflows.
- The UI language is English for the first release.
- Receipts use a print-friendly page. Report export is not included.
- No live electronic prescriptions, payment gateways, insurers, suppliers, accounting services, or government integrations are included.
- Development and demonstrations use fictional data only.

## 8. Repository structure

```text
project/
  docs/
  frontend/
    src/
      components/
      features/
      pages/
      services/
      types/
  backend/
    Pharmacy.Api/
    Pharmacy.Application/
    Pharmacy.Domain/
    Pharmacy.Infrastructure/
    Pharmacy.Tests/
  database/
    seed/
  README.md
  .env.example
```

EF Core migrations are maintained with `Pharmacy.Infrastructure`. The `database/seed` directory contains only fictional data scripts. Frontend and backend configuration secrets are provided through environment variables and are never committed.

## 9. Development and collaboration rules

- Use feature branches, pull-request review, and one shared formatter/linter configuration.
- Store project documents with the source code; update affected documents with each API/schema/workflow change.
- Backend DTOs and frontend TypeScript types follow the API contract. Use one consistent API error shape.
- Keep clinical/business rules in backend application services; keep database constraints as a second integrity boundary.
- Use EF Core migrations for schema changes; do not make undocumented manual schema edits.
- Tests use fictional seed data. xUnit covers backend services/API behavior; Vitest and React Testing Library cover frontend behavior.

## 10. Official technology references

- [.NET releases and support](https://learn.microsoft.com/en-us/dotnet/core/releases-and-support)
- [React versions](https://react.dev/versions)
- [EF Core releases and planning](https://learn.microsoft.com/en-us/ef/core/what-is-new/)
- [SQL Server 2025 lifecycle](https://learn.microsoft.com/en-us/lifecycle/products/sql-server-2025)
