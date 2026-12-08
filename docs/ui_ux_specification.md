# Pharmacy Management System — UI/UX Specification

**Document status:** Project baseline  
**Project type:** College database course project  
**Version:** 1.0  
**Related documents:** Requirements Specification; Use Cases and Workflows; Role and Permissions Matrix; API Contract; Data Dictionary

## 1. Purpose and design principles

This document describes the screens, navigation, forms, and interaction states for the pharmacy system prototype. It gives the frontend and backend team one shared view of what users should see and what each screen needs from the API.

Design principles:

- Keep routine pharmacy tasks quick to find and easy to understand.
- Show enough product details to distinguish similar strengths, forms, and pack sizes.
- Make stock status and batch expiry visible before a sale or dispense is confirmed.
- Use the same field names, status vocabulary, validation messages, and role access described in the API contract and data dictionary.
- Show what happened after an action. Do not silently swallow errors or display stale stock as current.
- Use fictional data only in screenshots and demonstrations.
- The interface is responsive and records workflows; it does not make clinical decisions or invent prescription details.

## 2. Navigation by role

After sign-in, show a role-specific navigation menu. Hide unavailable actions in the UI, while still requiring backend permission checks.

| Navigation item | Admin | Pharmacist | Inventory |
|---|---:|---:|---:|
| Dashboard | Yes | Yes | Yes |
| Product search/catalogue | View | View | View and maintain (per the Role and Permissions Matrix) |
| Sales/checkout | Summary only | Yes | No |
| Prescription queue | Read-only details | Yes | No |
| Suppliers and purchase orders | View | No | Yes |
| Deliveries/receiving | View | No | Yes |
| Batches and stock movements | View | View task-relevant details | Yes |
| Stock count/adjustment | View | No | Yes |
| Returns | Summary | Customer returns/refunds | Supplier returns |
| Reports | System-wide, role-limited data | Sales and permitted operational reports | Inventory/purchasing reports |
| Users/roles | Yes | No | No |
| Audit log | Yes | No | No |
| Account/profile/logout | Yes | Yes | Yes |

Navigation follows the Role and Permissions Matrix. Do not create a separate Cashier menu or role; cashier tasks belong to Pharmacist.

## 3. Screen inventory

| Screen ID | Screen | Main user | Main purpose / API area |
|---|---|---|---|
| UI-01 | Sign-in | All roles | Authenticate; `/auth/login` |
| UI-02 | Dashboard | All roles | Role-specific summaries, alerts, and shortcuts |
| UI-03 | Product search/results | All roles | Find catalogue items; `/products/search` |
| UI-04 | Product detail/edit | Admin, Inventory | View or maintain permitted catalogue fields; `/products/{id}` |
| UI-05 | Batch detail/movement history | All roles, filtered | Review lot, expiry, balance, and stock changes; `/batches` |
| UI-06 | Supplier list/detail | Admin, Inventory | View or maintain suppliers; `/suppliers` |
| UI-07 | Purchase order list/detail/form | Inventory; Admin read-only | Create, submit, receive, or cancel an order; `/purchase-orders` |
| UI-08 | Goods receipt | Inventory | Record delivered quantities, lot, expiry, and discrepancies; `/goods-receipts` |
| UI-09 | Stock count/adjustment | Inventory | Record count changes, damage, or wastage; `/stock-adjustments` |
| UI-10 | Checkout | Pharmacist | Search/add items, collect payment, complete sale; `/sales/checkout` |
| UI-11 | Sale detail/return | Pharmacist; Admin summary | View receipt or process permitted refund/void; `/sales/{id}` |
| UI-12 | Prescription queue | Pharmacist; Admin read-only | Find prescriptions by patient, item, and status; `/prescriptions/queue` |
| UI-13 | Prescription detail/review/dispense | Pharmacist | Record source details, review, prepare, and dispense; `/prescriptions/{id}` |
| UI-14 | Reports | Role-specific | View permitted sales, inventory, purchasing, and work-queue reports |
| UI-15 | User management | Admin | Create/update/deactivate accounts and assign roles |
| UI-16 | Audit log | Admin | Filter sensitive activity; `/audit-logs` |

## 4. Screen behavior and content

### UI-01 — Sign-in

- Fields: username and password.
- Actions: Sign in; show/hide password; optional password reset only if implemented.
- On success, load `/auth/me` or use the authenticated user response and route to the correct dashboard.
- On failure, show a generic error; do not reveal whether the username or password was wrong.
- Do not prefill demo credentials in a shared or public deployment.

### UI-02 — Dashboard

Show only information needed by the active role. Use clear cards or concise lists, such as:

- **Admin:** account activity, selected system totals, recent audit events, and summary alerts. Do not show patient-specific prescription details by default.
- **Pharmacist:** checkout shortcut, prescriptions awaiting review/clarification, pending pickup or partial dispense items if included, and role-permitted sales summary.
- **Inventory:** low stock, near-expiry/expired/quarantined batches, open orders, and deliveries awaiting confirmation.

Each summary should link to the relevant filtered list. Display timestamps and date ranges clearly.

### UI-03 — Product search/results

- Search input supports barcode scan/entry, exact name, generic name, strength/form, category, aliases, and partial text as separate or clearly labeled modes.
- Results show brand name, generic name if available, strength, dosage form, pack size, current price, active state, and saleable quantity/availability.
- Make inactive, out-of-stock, expired-only, recalled, or quarantined status obvious in text; do not rely on color alone.
- Similar products appear as separate rows with differentiating fields visible.
- Exact/no-result and partial-result states must be distinguishable.
- Provide keyboard navigation and focus management so barcode/search workflows can be used efficiently.
- A search result is not a stock reservation. Checkout and dispense recheck stock on the backend.

### UI-04 — Product detail/edit

- View mode displays catalogue details separately from batch stock.
- Edit mode appears to Inventory only; Admin has read-only access to the catalogue.
- Use the Data Dictionary for field labels and validation. Do not allow users to edit batch quantity here.
- Use an explicit deactivate action with a confirmation message; do not offer physical delete.
- On duplicate code/barcode, show the backend field error beside the input.

### UI-05 — Batch detail and movements

- Show product identity, lot number, received/expiry dates, quantity received, current balance, and batch status.
- Show a chronological movement table with date/time, movement type, quantity change, reason, and actor when permitted.
- Inventory quarantine actions require a reason and confirmation. Release is requested by Inventory and approved by Admin. Blocked batches are visibly excluded from saleable availability.

### UI-06 — Supplier and purchase orders

- Supplier list supports search and active/inactive filters.
- Purchase-order list supports supplier, status, and date filters.
- The order form records product lines, requested quantities, and optional notes. Actual unit cost is entered when receiving a delivery.
- Show clear order status and allowed next actions. Prevent editing submitted/received orders except through explicitly allowed workflows.
- Admin sees permitted read-only summaries; Inventory sees create/edit/submit controls.

### UI-07/UI-08 — Goods receipt

- Show ordered versus received quantity for each line and the remaining quantity.
- Receipt line captures product, received date, expiry date, actual quantity, unit cost, and any discrepancy reason. A supplier lot number can be entered, or the system generates one on confirmation.
- Require review of discrepancies before confirmation.
- Confirmation warns that stock and batch records will be updated. Disable repeat submission while the request is pending; use API idempotency support.
- A successful receipt screen shows receipt reference, created batches, and updated order state.
- If confirmation fails, explain that no receipt was committed and allow correction/retry.

### UI-09 — Stock count/adjustment

- Select product and batch; show current balance and status before entry.
- Enter the physically counted quantity; the backend calculates the signed adjustment.
- Require a reason and show the resulting balance for confirmation.
- Do not allow a change that would make balance negative or release a blocked batch by changing quantity.
- After success, display the stock movement reference and refreshed batch balance.

### UI-10 — Checkout

- Search/scan a product, confirm strength/form/pack size, and add quantity to a basket.
- Basket columns: product description, quantity, current unit price, line total, and remove/edit action.
- Show the subtotal and total from the backend; no tax or discount is applied. Do not treat browser-calculated totals as final.
- Optional customer field must not be required for a walk-in sale.
- Payment area allows exactly one method: cash or card. Split tender is not supported.
- Before confirmation, summarize items and total. Make the checkout action explicit.
- On success, show a print-friendly receipt with sale reference, items, totals, payment method, and time; provide print/reprint actions.
- On insufficient stock or a stock change, show updated availability and allow the Pharmacist to revise the basket. Do not silently reduce quantity.

### UI-11 — Sale detail, refund, and void

- Display original sale and prior return/void history.
- Refund form selects eligible sale lines/quantities, amount, reason, and returned-stock disposition.
- Show the remaining refundable quantity/amount before confirmation.
- Require a confirmation step; upon success show a linked refund reference.
- Never remove the original sale from history. Returned goods are not automatically marked saleable.

### UI-12/UI-13 — Prescription queue and detail

- The active queue shows work in progress with status filters and search by prescription number, patient, or item. Dispensed and cancelled prescriptions appear in separate history views. Admin sees read-only details. Pharmacist can manage the active workflow.
- Each new prescription line uses a catalogue product, a quantity, and optional notes. The form and queue omit issue date and source.
- Review action requires a selected outcome and, where needed, a note. Do not present automatic clinical suggestions.
- Dispense form shows prescribed, previously dispensed, remaining, and proposed quantities separately.
- The backend allocates eligible batches automatically using FEFO. Show the assigned lot/expiry and allocation result before confirmation; Pharmacist cannot override the allocation.
- Partial dispensing records the exact quantity and remaining status. Do not imply that the prescription is complete while quantity remains.
- Successful dispense confirmation displays the dispense reference and batch allocation summary.
- Cancellation requires a reason and preserves the record/history.

### UI-14 — Reports

- Show report title, applied date range/filters, last refreshed time, and role-appropriate columns.
- Distinguish no matching rows from loading or failure.
- Money values include the agreed currency; quantities include their units.
- Report export is not included in the first release.

### UI-15/UI-16 — User management and audit

- User form fields: full name, username, optional email, role, active state, and password setup/reset action.
- Role choices are exactly Admin, Pharmacist, and Inventory.
- Deactivation uses confirmation and preserves history.
- Audit filters include date range, actor, action, and target. Patient details and secrets must not be exposed in audit payloads.

## 5. Shared form, validation, and feedback rules

- Use consistent labels, required markers, help text, and button wording across screens.
- Validate required fields and obvious formatting errors in the frontend for quick feedback; backend errors remain authoritative.
- Display field-level errors from the common API `fieldErrors` object beside the relevant input and retain other entered values when possible.
- Use the same status labels and values as the Data Dictionary. If the UI uses friendlier labels, map them consistently without changing the API/database values.
- Disable submit while an operation is pending. Prevent accidental double-click submission; still use backend idempotency for critical transactions.
- Confirmation dialogs should state the specific consequence, such as “This will record the sale and deduct stock from these batches.”
- Success messages should identify the completed action and reference number where available.
- Errors should explain a next step without exposing stack traces, credentials, internal database details, or unnecessary personal data.

## 6. Layout and responsive behavior

- Optimize the primary workflows for desktop pharmacy-counter use, while keeping layouts usable on tablet-sized screens.
- Keep primary navigation and the active role visible; provide a clear way to sign out.
- Use consistent page titles, filters, tables, empty states, and action placement.
- Tables should keep key identifiers and status visible, support horizontal scrolling or a compact row layout on narrow screens, and avoid hiding critical expiry or availability details.
- Use a consistent design system for spacing, typography, buttons, forms, alerts, and status badges. Use a neutral, high-contrast light theme with consistent spacing, typography, buttons, forms, alerts, and status badges.

## 7. Accessibility and usability requirements

- All controls must have visible labels and keyboard-operable behavior.
- Maintain clear focus indicators and logical tab order, especially for search, basket, and prescription forms.
- Do not use color alone to communicate status, errors, or availability; pair color with text/icon/label.
- Provide readable contrast and text sizing; allow validation messages to be announced/read with the field.
- Destructive or irreversible actions require a confirmation step and an accessible explanation.
- Preserve user input after recoverable validation errors where practical.

## 8. UI-to-API mapping

| UI screen | API endpoints |
|---|---|
| Sign-in | `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` |
| Product search/detail | `GET /products/search`, `GET /products`, `GET /products/{productId}` |
| Product edit | `POST /products`, `PATCH /products/{productId}`, `POST /products/{productId}/deactivate` |
| Purchase orders | `GET /purchase-orders`, `POST /purchase-orders`, `PATCH /purchase-orders/{orderId}`, submit/cancel actions |
| Receiving | `POST /purchase-orders/{orderId}/receipts`, `POST /goods-receipts/{receiptId}/confirm` |
| Inventory | `GET /batches`, `GET /batches/{batchId}/movements`, `POST /stock-adjustments`, quarantine/release actions |
| Checkout/sale | `POST /sales/checkout`, `GET /sales`, `GET /sales/{saleId}` |
| Returns | `POST /sales/{saleId}/returns`, `POST /sales/{saleId}/void`, `POST /supplier-returns` |
| Prescription | prescription queue/create/detail/review/dispense/cancel endpoints |
| Reports/audit | `/reports/*`, `GET /audit-logs` |

## 9. UI implementation baseline

- Build a responsive English-language React 19.3 web application using TypeScript and Vite. Support desktop, tablet, and mobile widths; prioritize desktop for pharmacy-counter work.
- Use CSS Modules and shared CSS variables for consistent colors, spacing, typography, controls, alerts, and status badges.
- Use secure cookie sessions for authentication. The frontend calls the ASP.NET Core API and never accesses SQL Server directly.
- Format money in EGP, quantities with their units, dates as `YYYY-MM-DD` in forms, and timestamps for Africa/Cairo time.
- Use the canonical status values from the Data Dictionary. Report export is excluded; receipts have print-friendly views.
- Apply FEFO automatically for sale and dispense batch allocation. The interface displays the assigned batches and does not offer manual override.
- Follow the role matrix for operational permissions. Pharmacist manages prescriptions and checkout. Admin manages accounts and configuration and can read prescription details in the queue.
