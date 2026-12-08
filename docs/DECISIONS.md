# Baseline Resolution Decisions

Where minor discrepancies existed across the 10 baseline specification documents, the implementation uses the following consistent rules:

1. **`sale.sale_status`:** Supports `completed`, `partially_refunded`, `refunded`, and `voided` (aligning `use_cases_and_workflows.md` Section 6 and `api_contract.md` `POST /sales/{saleId}/void`).
2. **`goods_receipt.status`:** Supports `draft`, `confirmed`, and `cancelled` (aligning `data_dictionary.md` Section 8, `use_cases_and_workflows.md` Section 6, and `api_contract.md` Section 5).
3. **Catalogue write permissions:** Product create/update/deactivate endpoints are restricted to `Inventory` (`Admin` is read-only), matching `api_contract.md` Section 4 and `ui_ux_specification.md` UI-04.
4. **Authentication session:** Uses ASP.NET Core Identity secure cookie sessions (`HttpOnly`, `SameSite=Lax`, `Secure` outside local HTTP) plus `GET /api/v1/auth/antiforgery` and `X-CSRF-TOKEN`; `POST /auth/login` returns `{ data: { user } }`.
5. **Prescription dispense FEFO:** Backend performs automatic FEFO batch allocation; clients submit `{ prescriptionLineId, productId, quantityDispensed }` without choosing batches (`api_contract.md` Section 11).
6. **Monetary precision:** `purchase_order_line.expected_unit_cost` and `customer_return_line.refund_amount` use `DECIMAL(12,2)` consistent with all EGP monetary columns.
7. **Admin user management & quarantine rejection routes:** Implemented `/api/v1/users` (`GET`, `POST`, `PATCH /{userId}`, `POST /{userId}/reset-password`) for FR-003/UC-12/UI-15 and `POST /api/v1/batches/{batchId}/reject-release` for Admin quarantine rejection.
