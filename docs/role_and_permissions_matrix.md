# Pharmacy Management System — Role and Permissions Matrix

**Document status:** Project baseline  
**Project type:** College database course project  
**Version:** 1.0  
**Related documents:** Project Brief and Scope; Requirements Specification; Use Cases and Workflows

## 1. Purpose

This matrix defines which actions each application role may perform. It is the shared reference for frontend navigation, backend authorization, and permission tests. Hiding a button in the frontend does not grant security; every protected action must also be checked by the backend.

The application has exactly three roles: **Admin**, **Pharmacist**, and **Inventory**. Pharmacist includes cashier duties. There is no separate cashier role.

## 2. Permission legend

| Code | Meaning |
|---|---|
| **C** | Create a record |
| **R** | Read/view a record |
| **U** | Update a record |
| **D** | Deactivate/cancel using a documented status change; do not physically delete historical records |
| **X** | Execute a workflow action, such as checkout or receive delivery |
| **A** | Approve/complete a controlled workflow action |
| **—** | No access |
Role permissions apply system-wide; record ownership is not restricted to the creator.

“Admin” has system administration responsibilities and can read patient names and prescription details in the prescription queue. The Pharmacist manages the prescription workflow.

## 3. Role summary

| Role | Primary responsibility |
|---|---|
| **Admin** | Manage accounts, roles, configuration, audit records, and system-wide operational summaries. |
| **Pharmacist** | Handle prescription review/dispensing and cashier operations, including sales, payments, receipts, and permitted refunds. |
| **Inventory** | Handle suppliers, purchase orders, deliveries, batches, stock counts/adjustments, inventory quarantine, and stock reports. |

## 4. Permission matrix

| Feature / action | Admin | Pharmacist | Inventory | Notes |
|---|---:|---:|---:|---|
| Sign in and view role-specific home screen | R | R | R | Active individual account required. |
| Create/update/deactivate user accounts | C/U/D | — | — | Admin cannot physically delete an account with historical activity. |
| Assign one of the three roles | A | — | — | Log role changes in audit history. |
| Change system configuration | U | — | — | Only agreed non-clinical prototype settings. |
| View user audit history | R | — | — | Admin access; sensitive changes must still be attributable to the actor. |
| Search/view product catalogue | R | R | R | Search results may show current saleable availability. |
| Create/update/deactivate product catalogue entries | U | C/U/D | — | Admin and Pharmacist can edit existing entries. Pharmacist can create or deactivate entries. |
| Manage product aliases/barcodes | U | C/U/D | — | Duplicate barcodes/product codes must be rejected. |
| View batch/lot details and stock movement history | R | R | R | Pharmacist sees the detail needed for sale/dispense; Admin views operational detail only when needed for support/audit. |
| Create/update supplier records | C/U | C/U | — | Admin and Pharmacist can add suppliers, edit contact details, and change active status. |
| Create/update/submit/cancel purchase orders | R | — | C/U/D/X | Admin may view order summaries; Inventory performs purchasing workflow. |
| Receive a delivery and create batches | R | — | C/X | Receipt, batches, and stock movement are recorded together. |
| Record stock count or adjustment | R | — | C/X | Inventory records reason; adjustment is audited. |
| Quarantine/release batch | X/A | — | — | Admin can quarantine or immediately release an eligible batch and resolve existing release requests. A reason is required for quarantine and rejection and optional for release and approval. |
| View low-stock, expiry, recall, and inventory reports | R | - | - | The Pharmacist dashboard displays operational stock counts. |
| Create/view customer and patient references | Limited R | C/R/U | — | Pharmacist accesses patient data for prescription workflow. Admin does not see clinical details by default. Confirm whether Inventory needs customer information (default: no). |
| Create/update prescription and prescription lines | — | C/R/U | — | Pharmacist only. Amendments must preserve history. |
| Review/approve prescription for preparation | — | A | — | Pharmacist records review; system does not make clinical decisions. |
| Record full/partial dispense and batch allocation | — | X/A | — | Pharmacist; stock and dispense records commit together. |
| View prescription queue/status | R (read-only details) | R | — | Admin sees patient names, prescription metadata, directions, and line quantities. Pharmacist also sees dates of birth, review notes, and dispense history. |
| Create sale and sale lines | R (summary) | C/X | — | Pharmacist performs cashier duties. |
| Record payment and issue/reprint receipt | R (summary) | C/X | — | Payment details are limited; do not store full payment-card credentials. |
| Void/refund sale | X/A | X/A | - | Admin or Pharmacist records a reason and links the action to the original sale. |
| Record customer-return disposition | X | X | - | Admin or Pharmacist records disposition; only eligible stock may return to available inventory. |
| Record supplier return | R (summary) | — | X | Inventory links it to supplier/receipt and stock movements. |
| View sales/payment/refund reports | R | - | - | The Pharmacist uses Sales & Returns for cashier duties. |
| View system-wide aggregate dashboard | R | — | — | Avoid patient-identifying content. |
| View product/order/receiving reports | R | - | - | Pharmacist can view supplier purchase logs through Purchase Orders. |


## 5. General authorization rules

1. The backend checks the authenticated user's role for every protected API operation.
2. The frontend only displays actions appropriate to the role, but the backend remains the security boundary.
3. Denied actions return a consistent authorization error and do not change data.
4. Users have individual accounts. Shared accounts are not allowed.
5. Every sensitive action records the actor and timestamp; actions that change stock, cancel/refund, alter permissions, or release quarantined stock also require a reason where applicable.
6. Historical sales, prescription, audit, and stock records are not physically deleted. Use a permitted cancellation, reversal, deactivation, or status transition.
7. Admin may read prescription directions in the queue. Review notes and dispense history remain limited to the Pharmacist. Payment secrets are outside the application scope.
8. Inventory cannot complete prescription review or dispensing. Pharmacist cannot alter supplier receiving or stock counts unless the team explicitly adds and tests that permission.
9. Report pages and report API endpoints require the Admin role. Pharmacist dashboard counts use a separate operational endpoint. Receipts have print-friendly views.
10. Any role or permission change must update this matrix, the API authorization rules, the UI behavior, and related tests together.

## 6. Permission test cases

| Test ID | Scenario | Expected result |
|---|---|---|
| PERM-01 | Pharmacist requests user-role assignment | Backend denies request; no account changes. |
| PERM-02 | Inventory attempts to complete prescription review/dispensing | Backend denies request; no prescription or stock changes. |
| PERM-03 | Pharmacist attempts to receive supplier delivery | Backend denies request; no batch or stock movement is created. |
| PERM-04 | Inventory attempts to create a retail sale | Backend denies request; no sale/payment is created. |
| PERM-05 | Pharmacist attempts to sell expired or quarantined batch | Backend rejects allocation; no checkout is committed. |
| PERM-06 | Admin opens the prescription work-queue report | Only aggregate, non-identifying counts are returned; patient-specific details are unavailable. |
| PERM-07 | Unauthorized user calls a protected endpoint directly | Backend denies the request even if the user bypasses the UI. |
| PERM-08 | User performs an allowed stock adjustment | Movement records user, timestamp, reason, batch, and quantity change. |
| PERM-09 | Admin opens Sales & Returns | Eligible sales offer Return / Refund and Void. Partially refunded sales offer Return / Refund. |

## 7. Authorization rules

- Admin manages accounts, role assignments, non-clinical configuration, audit review, and aggregate reports. Admin can read patient names and prescription details in the queue.
- Pharmacist manages prescription workflows and cashier duties, including sales, payments, receipts, and permitted customer returns/refunds.
- Inventory maintains catalogue records and manages suppliers, purchase orders, goods receiving, batch inventory, counts/adjustments, quarantine, supplier returns, and inventory reports.
- Admin can quarantine a batch, release it when its expiry date is in the future or absent, and approve or reject existing release requests. The system records the actor, timestamp, and any reason supplied.
- Permissions are role-based and apply across records; individual record ownership is not used.
- Report export is not available in the first release. Each role sees only its permitted report details.
