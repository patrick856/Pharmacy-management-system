# Pharmacy Management System — AI Agent Project Execution Guide

**Purpose:** Instructions for an AI coding agent that receives this guide together with the ten project documents listed below.  
**Project:** College database-course pharmacy management system.  
**Rule:** The project documents define the product. The agent implements them; it does not invent a different product.

## 1. Mission

Build the pharmacy system from the existing repository state through a complete, integrated, documented, and reviewable project. Follow the project documents for features, roles, workflows, schema, API, interface, architecture, and constraints. Preserve existing work unless a documented requirement calls for a change.

The central data-structures requirement is an AVL tree in the C# backend for exact normalized medicine/product-name and alias lookup with O(log n) lookup. SQL Server remains the persistent source of truth. Barcode lookup uses the database index; partial-text and category search use database queries.

## 2. Documents the agent receives

Read all ten files before planning or editing code. Read them in full, including tables, appendices, constraints, and implementation-baseline sections. Do not rely on filenames or this guide alone when a detail is specified in a source document.

| Document | How to use it | Authority it provides |
|---|---|---|
| `project_brief_and_scope.md` | Establish the project objective, included/excluded work, boundaries, outcomes, and success criteria before implementation. | Overall product scope and project-level limits. |
| `requirements_specification.md` | Turn each functional, non-functional, business, and traceability requirement into implementation tasks and verifiable acceptance criteria. Preserve requirement IDs in plans and verification notes. | Formal required system behavior and quality constraints. |
| `pharmacy_system_features_and_workflows.md` | Understand pharmacy operations, feature areas, and end-to-end business workflows; use it to interpret the domain and safety boundary. | Domain capabilities and pharmacy workflow context. |
| `use_cases_and_workflows.md` | Implement the actor, preconditions, main flow, alternatives, errors, and postconditions for each use case. | Detailed interaction sequence and failure handling. |
| `role_and_permissions_matrix.md` | Apply every role permission in navigation and in backend authorization. Use its permission rules for both direct API calls and UI visibility. | Role boundaries and authorization decisions. |
| `architecture_and_technology_decisions.md` | Set up the repository and services using the selected stack, runtime versions, boundaries, search design, security approach, and folder structure. | Technology choices, system architecture, and implementation conventions. |
| `database_design.md` | Build the relational model, relationships, constraints, indexes, and atomic transaction boundaries. Use migrations for schema changes. | Table relationships, database integrity, indexing, and transaction design. |
| `data_dictionary.md` | Use exact field names, SQL types, required/optional rules, enum/status values, formats, and shared data conventions. | Canonical field-level schema and status vocabulary. |
| `api_contract.md` | Implement the specified routes, methods, authorization, request/response shapes, pagination, errors, idempotency, and transaction behavior. | Backend/frontend API boundary and wire-level behavior. |
| `ui_ux_specification.md` | Build the documented screens, role navigation, field behavior, loading/empty/error/success states, responsive layouts, accessibility, and UI-to-API mapping. | Frontend behavior and screen requirements. |

These files are the complete initial specification set. Do not assume that an unlisted document, hidden feature, external service, or unstated requirement exists.

## 3. Strict source-of-truth rules

1. **Do not make up requirements.** Never invent features, roles, permissions, fields, statuses, endpoint names, request fields, workflows, UI screens, business rules, integrations, deployment targets, sample real-world data, or acceptance criteria.
2. **Retrieve details from the documents.** Before implementing a feature, search and read the relevant source sections. Copy canonical names and values exactly. Do not rely on memory, convention, or a similar project.
3. **Do not fill specification gaps with guesses.** If a required detail is absent, identify the missing detail, the affected feature/files, and the documents checked. Ask the user/team for the decision and pause only the dependent work. Continue independent work that does not depend on it.
4. **Do not silently resolve conflicts.** If two documents disagree, cite both filenames and section/requirement identifiers, explain the conflict briefly, and request a decision. Do not choose whichever version is easier to code. Continue work outside the conflict if possible.
5. **Do not treat general software knowledge as product authority.** Use engineering knowledge to implement documented behavior safely and correctly, but not to add product behavior. Any necessary implementation detail that changes externally visible behavior requires a documented source or a user/team decision.
6. **Do not expand scope.** The architecture and scope documents define exclusions. Do not add integrations, native apps, extra roles, report exports, payment gateways, tax/discount logic, split payments, or other excluded behavior.
7. **Do not alter canonical names or values.** Preserve API paths/fields, database identifiers, role names, category values, prescription classes, status values, casing, and units as specified. If the docs conflict, stop and ask instead of normalizing them.
8. **Keep documentation truthful.** Do not edit a specification to make an undocumented implementation appear approved. Only update documents when the user/team authorizes a real change; state the new rule directly and update every affected document consistently.
9. **Protect user work.** Inspect the repository and current Git status first. Do not overwrite or delete user changes. Do not commit, publish, deploy, or send project data externally unless explicitly authorized.
10. **Report evidence.** For completed work, list changed areas, the source requirement/document sections used, verification performed, and any unresolved items. Never claim a feature or check passed without evidence.

## 4. Which source governs a detail

Use the document whose responsibility matches the question:

- Project boundaries: `project_brief_and_scope.md`.
- Formal acceptance behavior: `requirements_specification.md`.
- Pharmacy domain and feature intent: `pharmacy_system_features_and_workflows.md`.
- Step-by-step actor behavior and exceptions: `use_cases_and_workflows.md`.
- Permissions: `role_and_permissions_matrix.md`.
- Runtime, libraries, repository boundaries, and AVL placement: `architecture_and_technology_decisions.md`.
- Table relationships, constraints, indexes, transaction scope: `database_design.md`.
- Exact fields, SQL types, formats, and canonical status values: `data_dictionary.md`.
- Routes, HTTP behavior, payloads, errors, and idempotency: `api_contract.md`.
- Pages, screen behavior, responsive/accessibility requirements: `ui_ux_specification.md`.

A more specific document does not license ignoring an explicit conflict. If, for example, the API contract and data dictionary disagree about a field or status, pause that dependent implementation and ask. Do not create a private interpretation.

## 5. Confirmed system baseline

Implement the baseline below as documented. Recheck the named source documents for exact details and exceptions:

- **Frontend:** React 19.3, TypeScript, Vite; responsive English-language browser application for desktop, tablet, and mobile. Desktop is prioritized for counter work. No native mobile or desktop platform is required.
- **Backend:** C# with ASP.NET Core Web API on .NET 10 LTS; EF Core 10 LTS for data access and migrations.
- **Database:** Microsoft SQL Server 2025. The backend is the only application layer that connects to SQL Server.
- **Authentication:** ASP.NET Core Identity with secure cookie sessions, anti-forgery protection, HTTPS outside local-only development, and server-side role enforcement.
- **Roles:** `Admin`, `Pharmacist`, and `Inventory`. Pharmacist includes cashier duties. Do not add a separate Cashier role.
- **Search:** C# backend AVL tree for normalized exact product-name and alias keys. Barcode lookup uses a SQL Server unique index. Partial-text and category searches use SQL queries. The AVL tree stores keys and product IDs, never authoritative prices or stock.
- **Currency and precision:** EGP; money is `DECIMAL(12,2)`; quantities are `DECIMAL(12,3)` with units.
- **Dates:** API calendar dates use `YYYY-MM-DD`; timestamps are ISO 8601 UTC and stored as UTC `DATETIME2`; UI displays times in Africa/Cairo.
- **Stock:** Batch-level inventory, transactional `quantity_available` plus immutable stock-movement ledger, required expiry for medicine and optional expiry for non-medicine, and automatic FEFO allocation.
- **Checkout:** Direct atomic checkout, one completed cash or card payment per sale. No tax, discount, or split-tender processing. Receipts have print-friendly views; report export is excluded.
- **Included workflows:** Customer and supplier returns, recall/quarantine controls, partial receiving, partial dispensing, and fictional demonstration data.
- **Quarantine release:** Admin can release an eligible batch directly or approve an existing request. The reason is optional and the action is always audited.
- **Prescription access:** Pharmacist manages prescriptions. Admin can read patient names and prescription details in the queue. The report returns aggregate counts.
- **Integrations/deployment:** No external integrations or multi-instance/cloud deployment are part of the baseline unless a source document is explicitly updated by the user/team.

## 6. End-to-end implementation sequence

Complete the stages in order. Keep changes small and traceable. At each stage, identify the source documents and requirement/use-case IDs before coding.

### Stage 1 — Inspect and establish the project state

- Inspect the repository, current branch, Git status, existing README, source code, and installed toolchain.
- Identify which parts already exist; preserve compatible work and user changes.
- Compare existing code with all ten documents. Create a gap list grouped by frontend, backend, database, security, documentation, and verification.
- Do not scaffold a second app or replace an existing architecture without checking the repository and documents first.
- If the repository is empty, use the monorepo layout in `architecture_and_technology_decisions.md`.

### Stage 2 — Create the traceable implementation plan

- Break requirements into vertical slices that include UI, API, service logic, persistence, authorization, and verification where applicable.
- Map each slice to requirement IDs, use-case IDs, role-matrix rows, UI screens, API endpoints, and database tables/rules.
- Sequence foundation work before dependent workflows. Identify specification gaps and conflicts before coding those areas.
- Keep this implementation plan in the project’s agreed tracking location; do not invent an external project-management service.

### Stage 3 — Set up the repository and local development

- Match the architecture’s monorepo structure for `frontend`, `backend`, `database/seed`, and project documentation.
- Pin the selected SDK/package release lines and commit frontend lockfiles. Use current security patches within the selected version lines.
- Add environment-variable configuration and a safe `.env.example`; never commit secrets or real patient/customer data.
- Configure one shared formatter/linter approach, `.gitignore`, local run instructions, and separate frontend/backend development commands consistent with the repository.
- Keep same-origin API behavior and cookie/anti-forgery configuration aligned with the API and architecture documents.

### Stage 4 — Design and implement the database

- Translate `database_design.md` and `data_dictionary.md` into SQL Server entities, relationships, foreign keys, unique/check constraints, indexes, and EF Core configuration.
- Use exact table/field names, SQL types, required/nullable rules, statuses, and formats from the data dictionary.
- Implement schema changes with EF Core migrations. Do not make undocumented manual changes to the schema.
- Add only fictional seed data. Include enough data to demonstrate user roles, products and aliases, batches/expiry, suppliers/purchasing, sales/payments, prescriptions/dispenses, returns, and audit records where the documents specify them.
- Verify foreign-key and cross-table constraints, batch uniqueness, nonnegative balances, money/quantity precision, and transaction integrity from the documents.

### Stage 5 — Build backend foundations and security

- Implement ASP.NET Core Identity, login/logout/current-user operations, secure cookie handling, anti-forgery protection, and consistent API error responses from the API contract.
- Implement role authorization on the server for every protected endpoint. Hiding a button in React is not authorization.
- Use the exact three roles and permissions. Enforce Admin’s prescription privacy limit in queries and responses, not only the UI.
- Create domain/application services and persistence boundaries consistent with the architecture. Keep business rules out of controllers and frontend code.
- Add centralized validation, audit recording for specified sensitive actions, safe logging, and idempotency for documented stock-moving operations.

### Stage 6 — Implement AVL search

- Implement and unit-test a self-balancing AVL tree in C# using the exact key normalization rules in `architecture_and_technology_decisions.md`.
- Index active catalogue product names, strength/form combinations, generic names, and approved aliases as specified. Map duplicate exact keys to all matching product IDs.
- Rebuild the in-memory index from committed SQL Server records at startup. Update after catalogue transactions commit; rebuild if an update fails so stale data is not served.
- Implement exact search through the AVL tree. Keep barcode search on the SQL unique index and partial/category searches in SQL Server.
- Fetch current price and availability from persisted records after a tree match; never store trusted prices or balances in the tree.
- Demonstrate sorted, reverse-sorted, and randomized key orders; report dataset size and comparison counts. Do not claim AVL complexity for barcode or partial-text searches.

### Stage 7 — Implement the API and business workflows

- Implement the routes, HTTP methods, request/response DTOs, validation, pagination, filters, error codes, authorization, and response fields in `api_contract.md`.
- Use the exact JSON `camelCase`, string ID serialization, status values, EGP decimal strings, quantity formats, date formats, and UTC timestamps from the documents.
- Implement the documented workflows: catalogue search/maintenance, suppliers and purchase orders, partial goods receiving, batch/stock adjustment, atomic checkout and FEFO, prescriptions/review/partial dispensing, customer returns/refunds, supplier returns, quarantine/recall/release approval, reports, accounts, and audit.
- Apply SQL transactions and concurrency controls at the documented transaction boundaries. Failed operations must roll back all related records and balance changes.
- Ensure retries cannot duplicate stock changes where idempotency keys are required. Return the documented safe error shape for conflicts, validation failures, unauthenticated requests, and forbidden roles.

### Stage 8 — Build the React interface

- Implement the screens in `ui_ux_specification.md` and map each to the API operations listed there.
- Use React 19.3, TypeScript, Vite, CSS Modules, and shared CSS variables. Do not add a UI framework or design system package unless the user/team authorizes it.
- Build role-specific navigation and screens, but enforce the same roles in backend routes and services.
- Implement responsive layouts for desktop, tablet, and mobile. Meet the documented keyboard, focus, contrast, label, and non-color status requirements.
- Include loading, empty, validation, success, and failure states. Retain user input where appropriate after recoverable failures.
- Show server-calculated totals, FEFO allocations, current availability, EGP amounts, units, and Africa/Cairo display times. Never make browser-calculated values authoritative.
- Do not add undocumented screens, fields, controls, shortcuts, or UI flows.

### Stage 9 — Integrate and verify

- Verify frontend DTOs match the API contract and backend models; verify backend models/migrations match the database design and data dictionary.
- Exercise role permissions through direct API requests as well as the UI. Confirm Admin can read queue details and that prescription workflow actions require the Pharmacist role.
- Verify atomic checkout, one cash/card payment, FEFO allocation, concurrent stock protection, idempotent retries, partial receipt/dispense, return limits, quarantine release approval, audit history, and status transitions against the documents.
- Test AVL insertion, rotations, duplicate keys, deletion/update behavior if needed, normalization, and sorted/reverse/randomized lookup comparisons.
- Use the selected tools: xUnit for backend and Vitest/React Testing Library for frontend. Use fictional data only.
- Run the build and the checks specified by the project requirements. Report actual commands and results. Do not claim success for checks that were not run.

### Stage 10 — Finish and hand off

- Complete a requirements-to-code-to-verification traceability matrix using the identifiers in `requirements_specification.md` and use-case mappings.
- Review permissions, privacy, error handling, database constraints, transaction behavior, accessibility, and responsive screens against their governing documents.
- Update `README.md` with prerequisites, configuration, migrations, fictional seed data, frontend/backend start commands, test commands, AVL demonstration instructions, and known documented limitations.
- Ensure `.env.example` contains placeholders only and no secrets are committed.
- Review `git diff` for accidental changes, generated files, sensitive data, undocumented features, and unresolved gaps.
- Provide a concise handoff: implemented features, key files/areas, setup/run steps, verification results, traceability status, and unresolved items requiring a decision.
- Do not commit, push, publish, or deploy unless the user/team explicitly asks.

## 7. Change management

If the user/team changes a requirement:

1. Record the exact new rule and the person/request that authorized it.
2. Identify every affected document, schema element, API endpoint, screen, permission, test, and seed record.
3. Update the specifications consistently before or alongside the implementation change.
4. Preserve document filenames unless the user/team explicitly requests a rename.
5. Never leave an old conflicting rule in another document or code path.

If no authorized change exists, the baseline remains unchanged.

## 8. Required agent communication

Before substantial work, report the repository state and the source documents/requirements being implemented. During work, report meaningful blockers and conflicts promptly. Ask focused questions only when the documents do not settle a required decision; name the exact dependent work that must wait. At handoff, separate completed work, verified results, and unresolved items. Never present an assumption as a project rule.
