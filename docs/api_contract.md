# Pharmacy Management System — API Contract

**Document status:** Project baseline  
**Project type:** College database course project  
**Version:** 1.0  
**Related documents:** Requirements Specification; Database Design; Data Dictionary; Role and Permissions Matrix

## 1. Purpose and conventions

This document defines how the frontend communicates with the backend. The API is proposed as REST over HTTPS with JSON. The team may choose a different implementation, but it must keep one agreed contract for request/response fields, status values, errors, and permissions.

- Base path: `/api/v1`
- JSON properties: `camelCase`; database columns remain `snake_case`.
- IDs: serialized as strings so the API does not depend on a database-specific integer size.
- Dates: `YYYY-MM-DD`.
- Timestamps: ISO 8601 with UTC or an explicit offset, e.g. `2026-12-07T13:20:00Z`.
- Money and decimal quantities: serialized as decimal strings, e.g. `"125.50"`; never use JSON floating-point values for money.
- Authentication: ASP.NET Core Identity secure cookie session (`HttpOnly`, `Secure`, `SameSite=Lax`) with anti-forgery protection for state-changing requests. The server determines the current user and role; clients never send a trusted user ID or role.
- Every protected route performs backend authorization according to the Role and Permissions Matrix.
- The backend is authoritative for price, totals, availability, workflow transitions, and validation.

## 2. Common response and error format

Successful responses use a consistent `data` wrapper. Collection responses include `meta` for pagination when needed.

```json
{
  "data": {
    "id": "prd_123",
    "brandName": "Example Product",
    "isActive": true
  }
}
```

Error responses use one shape for every endpoint:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Check the highlighted fields.",
    "fieldErrors": {
      "quantity": "Must be greater than zero."
    },
    "requestId": "req_abc123"
  }
}
```

`fieldErrors` may be omitted when the error is not tied to form fields. Do not return stack traces, secrets, password hashes, or unnecessary patient details.

| HTTP status | Use |
|---|---|
| `200 OK` | Successful read or update with a response body. |
| `201 Created` | New resource created. |
| `204 No Content` | Successful action with no response body, such as logout. |
| `400 Bad Request` | Malformed request or invalid query parameters. |
| `401 Unauthorized` | Missing, invalid, or expired authentication. |
| `403 Forbidden` | Authenticated user lacks permission. |
| `404 Not Found` | Resource does not exist or is not visible to the caller. |
| `409 Conflict` | State conflict, duplicate submission, insufficient stock, or invalid transition. |
| `422 Unprocessable Entity` | Well-formed request fails field or business validation. |
| `500 Internal Server Error` | Unexpected server failure; do not expose internal details. |

## 3. Authentication and current user

| Method and path | Role | Purpose |
|---|---|---|
| `POST /auth/login` | Public | Authenticate and start a session/return an access token. |
| `POST /auth/logout` | Any signed-in role | End the current session. |
| `GET /auth/me` | Any signed-in role | Return the caller's user ID, display name, and role. |

Login request:

```json
{
  "username": "demo.pharmacist",
  "password": "demo-password"
}
```

Successful response (token field depends on the selected session approach):

```json
{
  "data": {
    "accessToken": "<returned-by-auth-service>",
    "user": {
      "id": "usr_12",
      "fullName": "Demo Pharmacist",
      "role": "Pharmacist"
    }
  }
}
```

Do not commit real credentials. The demo account passwords belong only in the local setup guide/seed instructions, not in the API source or repository history.

## 4. Products and search

| Method and path | Allowed roles | Purpose |
|---|---|---|
| `GET /products/search` | Admin, Pharmacist, Inventory | Search products and return current details and saleable availability. |
| `GET /products` | Admin, Pharmacist, Inventory | List/filter catalogue records. |
| `GET /products/{productId}` | Admin, Pharmacist, Inventory | Read a product and permitted stock summary. |
| `POST /products` | Pharmacist | Create a catalogue product. |
| `PATCH /products/{productId}` | Admin, Pharmacist | Update permitted product fields. |
| `POST /products/{productId}/deactivate` | Pharmacist | Deactivate without deleting history. |

Search query parameters: `q` (required), `mode` (`exact`, `barcode`, or `partial`), optional `category`, `activeOnly`, `page`, and `pageSize`. The backend normalizes keys. Exact normalized product-name and alias search uses the backend AVL tree and runs in O(log n). Barcode search uses the SQL Server unique index; partial-text/category search uses SQL queries. Search always obtains current price and availability from persisted data.

Example:

```http
GET /api/v1/products/search?q=example%20500%20mg&mode=exact&page=1&pageSize=20
```

Example response:

```json
{
  "data": [
    {
      "id": "prd_123",
      "productCode": "MED-00123",
      "barcode": "6220000000000",
      "brandName": "Example Product",
      "genericName": "Example ingredient",
      "strength": "500 mg",
      "dosageForm": "tablet",
      "packSize": "20 tablets",
      "category": "medicine",
      "salePrice": "125.50",
      "currencyCode": "EGP",
      "isActive": true,
      "saleableQuantity": "18",
      "availability": "in_stock"
    }
  ],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 1 }
}
```

Create/update payloads may include only editable catalogue fields. Clients must not submit stock quantities through product endpoints. Product changes update/rebuild the AVL tree after the database commit.

## 5. Suppliers and purchasing

| Method and path | Allowed roles | Purpose |
|---|---|---|
| `GET /suppliers` | Admin, Inventory | Search/list supplier records. |
| `POST /suppliers` | Admin, Pharmacist | Create supplier. |
| `PATCH /suppliers/{supplierId}` | Admin, Pharmacist | Update, deactivate, or reactivate supplier. |
| `GET /purchase-orders` | Admin, Inventory | List orders with status/supplier/date filters. |
| `POST /purchase-orders` | Inventory | Create a draft purchase order with lines. |
| `GET /purchase-orders/{orderId}` | Admin, Inventory | Read order and receipt summary. |
| `PATCH /purchase-orders/{orderId}` | Inventory | Edit a permitted draft order. |
| `POST /purchase-orders/{orderId}/submit` | Inventory | Submit a draft order. |
| `POST /purchase-orders/{orderId}/cancel` | Inventory | Cancel an eligible order with a reason. |
| `POST /purchase-orders/{orderId}/receipts` | Inventory | Create a draft goods receipt. |
| `POST /goods-receipts/{receiptId}/confirm` | Inventory | Confirm receipt and atomically create/update batches and stock movements. |

Purchase-order create example:

```json
{
  "supplierId": "sup_45",
  "expectedDeliveryDate": "2026-12-15",
  "lines": [
    { "productId": "prd_123", "quantityOrdered": "30" }
  ]
}
```

Receipt confirmation example:

```json
{
  "lines": [
    {
      "purchaseOrderLineId": "pol_1",
      "productId": "prd_123",
      "receivedDate": "2026-12-07",
      "expiryDate": "2028-06-30",
      "quantityReceived": "20",
      "unitCost": "74.50",
      "discrepancyReason": "10 units still outstanding"
    }
  ]
}
```

Confirming receipt requires an `Idempotency-Key` header. Repeating the same key and request must not create duplicate stock. If any required receipt line fails validation, no receipt movement is committed unless the team explicitly designs a per-line partial-confirmation workflow.

Each line may include a supplier `lotNumber`. A blank or omitted value is replaced with a system lot number when the receipt is confirmed. The response returns the lot number recorded for each line.

## 6. Inventory and batch operations

| Method and path | Allowed roles | Purpose |
|---|---|---|
| `GET /batches` | Admin, Pharmacist, Inventory | Filter batches by product, status, expiry, or lot; returned detail is role-limited. |
| `GET /batches/{batchId}` | Admin, Pharmacist, Inventory | Read permitted batch details and current balance. |
| `GET /batches/{batchId}/movements` | Admin, Pharmacist, Inventory | View allowed stock movement history. |
| `POST /stock-adjustments` | Inventory | Record a count correction, damage, or wastage with reason. |
| `POST /batches/{batchId}/quarantine` | Inventory | Quarantine a batch and exclude it from saleable availability. |
| `POST /batches/{batchId}/approve-release` | Admin | Release a non-expired quarantined batch immediately or approve an existing release request. The request body and its `reason` field are optional. |
| `POST /supplier-returns` | Inventory | Record supplier return and decrease eligible batch stock. |

Adjustment example:

```json
{
  "batchId": "bat_77",
  "quantityDelta": "-2",
  "reason": "Two packs damaged during handling"
}
```

The backend derives the actor from authentication. It validates the batch status and resulting balance, writes a stock movement, and updates any stored balance in one transaction. A client cannot make an expired/recalled/quarantined batch saleable by sending a status or quantity in a product update.

## 7. Sales, checkout, and customer returns

| Method and path | Allowed roles | Purpose |
|---|---|---|
| `POST /sales/checkout` | Pharmacist | Validate basket, allocate eligible batches by FEFO, record one cash/card payment, and commit a completed sale atomically. |
| `GET /sales` | Admin, Pharmacist | List permitted sales and summaries. |
| `GET /sales/{saleId}` | Admin, Pharmacist | Read permitted sale/receipt details. |
| `POST /sales/{saleId}/returns` | Admin, Pharmacist | Create a linked refund/return and record stock disposition. |
| `POST /sales/{saleId}/void` | Admin, Pharmacist | Void a completed sale with no prior returns, with a reason and linked reversal. |
| `GET /reports/sales` | Admin | View sales summary. |

Checkout request example:

```json
{
  "customerId": null,
  "lines": [
    { "productId": "prd_123", "quantity": "2" }
  ],
  "paymentMethod": "cash"
}
```

The client does not submit trusted unit prices, batch balances, allocations, or totals. The backend retrieves current product prices, calculates the total without tax or discounts, validates the single cash/card payment, and allocates eligible batches automatically by FEFO. Split tender is not supported.

Checkout is a direct atomic operation and requires an `Idempotency-Key` header. There is no draft or preview checkout. If validation, FEFO allocation, payment recording, or database commit fails, no partial sale or stock change remains. Insufficient stock returns `409 Conflict` with a safe current availability message.

Return request example:

```json
{
  "reason": "Customer returned an unopened item",
  "lines": [
    {
      "saleLineId": "sl_900",
      "quantityReturned": "1",
      "refundAmount": "125.50",
      "stockDisposition": "quarantine",
      "batchId": "bat_77"
    }
  ]
}
```

The backend confirms quantities/amounts against the original sale and previous returns. Returned goods do not re-enter saleable stock automatically.

## 8. Prescription and dispensing operations

| Method and path | Allowed roles | Purpose |
|---|---|---|
| `GET /prescriptions/queue` | Admin, Pharmacist | List prescriptions and their line details. Use `status=active` for work in progress, `status=dispensed` or `status=cancelled` for history, and `q` to search by ID, patient, or item. The Pharmacist response also includes patient dates of birth, review notes, and dispense history when recorded. |
| `POST /prescriptions` | Pharmacist | Create prescription and lines from recorded source information. |
| `GET /prescriptions/{prescriptionId}` | Pharmacist | Read prescription detail. |
| `PATCH /prescriptions/{prescriptionId}` | Pharmacist | Correct permitted information while preserving audit history. |
| `POST /prescriptions/{prescriptionId}/review` | Pharmacist | Record review outcome or clarification status. |
| `POST /prescriptions/{prescriptionId}/dispenses` | Pharmacist | Record full/partial dispense, allocations, and stock movements atomically. |
| `POST /prescriptions/{prescriptionId}/cancel` | Pharmacist | Cancel an eligible prescription with a reason. |
| `GET /reports/prescription-work-queue` | Admin | View aggregate queue counts by status. |

The queue form sends a catalogue product and quantity per line, with optional notes in `directionsText`. The server supplies the product description when `prescribedItemText` is omitted and defaults an omitted source to `manual_entry`.

Create request example:

```json
{
  "patient": {
    "displayName": "Fictional Patient",
    "dateOfBirth": null
  },
  "prescriberId": "prv_2",
  "issueDate": "2026-12-06",
  "source": "paper",
  "lines": [
    {
      "productId": "prd_123",
      "prescribedItemText": "Example Product 500 mg tablets",
      "directionsText": "As written on the fictional prescription",
      "quantityPrescribed": "20"
    }
  ]
}
```

Review request example:

```json
{
  "outcome": "ready",
  "note": "Reviewed; fictional project record"
}
```

Dispense request example:

```json
{
  "lines": [
    {
      "prescriptionLineId": "prl_10",
      "productId": "prd_123",
      "quantityDispensed": "10",
      "allocations": [
        { "batchId": "bat_77", "quantity": "10" }
      ]
    }
  ]
}
```

The backend validates prescription state, remaining quantity, batch eligibility, and permissions. It automatically allocates batches by FEFO and returns the allocation summary. Dispense confirmation requires an `Idempotency-Key` header. Missing or inconsistent source information is flagged for pharmacist review; the API must not create missing directions or make a clinical decision.

## 9. Reports and audit

| Method and path | Allowed roles | Purpose |
|---|---|---|
| `GET /reports/inventory` | Admin | Stock balances, low stock, expiry, quarantine, and recall report. |
| `GET /reports/purchasing` | Admin | Purchase order, supplier, and receipt summary. |
| `GET /reports/sales` | Admin | Sales and refund totals and details. |
| `GET /reports/prescription-work-queue` | Admin | Aggregate prescription counts by status. |
| `GET /dashboard/admin` | Admin | Sales, refunds, and confirmed delivery value over 14 Cairo calendar days, plus all-time order counts by status. |
| `GET /dashboard/pharmacist` | Pharmacist | Inventory counts and active prescription queue counts. |
| `GET /audit-logs` | Admin | Filter audit events by date, actor, action, and target. |

Reports accept agreed filters such as `from`, `to`, `status`, `productId`, and pagination. Validate that `from` is not after `to`. The backend derives report totals from persisted records and limits details by role.

## 10. Common endpoint rules

- Collection endpoints use consistent pagination: `page` (1-based), `pageSize` (bounded), and response `meta` with `page`, `pageSize`, and `totalItems`.
- List filters use documented names and exact status values; unknown filters return `400` or `422` consistently.
- Create operations return `201`; successful reads/updates return `200`; delete-like operations are status changes and return `200` or `204`.
- Protected operations return `401` for missing/expired authentication and `403` for insufficient role permissions.
- Missing resources return `404`; invalid workflow transitions, duplicate idempotency requests with different bodies, and insufficient stock return `409`.
- Field validation errors use `422` with the common error body and `fieldErrors`.
- The server generates IDs, timestamps, audit actor IDs, and authoritative totals. Clients may send only user-editable fields.
- Stock-moving operations must be atomic and create corresponding stock movement rows.
- Cancellations and refunds create linked records or status transitions; they do not erase completed history.

## 11. API implementation conventions

- Frontend: React 19.3 with TypeScript and Vite. Backend: ASP.NET Core Web API on .NET 10 LTS and EF Core 10. Database: SQL Server 2025.
- Use secure cookie sessions with anti-forgery protection. HTTPS is required; same-origin deployment is used outside local development.
- Use JSON `camelCase`, string IDs, EGP amounts as decimal strings with two places, quantity strings with up to three decimals, dates as `YYYY-MM-DD`, and ISO 8601 UTC timestamps.
- Checkout directly creates a completed sale and one `cash` or `card` payment. Tax, discounts, split tender, and report export are excluded.
- FEFO allocation is performed by the backend. Clients do not choose batches for sales or dispenses. The server returns batch allocation details after success.
- Any Admin can release a non-expired quarantined batch or approve an existing release request. The audit entry includes the reason when supplied.
- Canonical statuses match the Data Dictionary and Use Cases documents exactly. Protected requests are validated and authorized by the backend.
