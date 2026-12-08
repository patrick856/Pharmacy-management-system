# Pharmacy Management System

College database-course community pharmacy management system implementing the complete baseline specification in `docs/`.

## Architecture & Stack

- **Frontend:** React 19.3, TypeScript, Vite, CSS Modules & shared CSS variables (`frontend/`)
- **Backend:** C# 14, ASP.NET Core Web API on .NET 10 LTS, EF Core 10 (`backend/`)
- **Database:** Microsoft SQL Server 2025 (`database/seed/01_schema_sqlserver2025.sql` + EF Core DbContext)
- **Authentication & Security:** Secure cookie sessions (`HttpOnly`, `SameSite=Lax`, `Secure` outside local HTTP), anti-forgery tokens (`X-CSRF-TOKEN`), and server-side role authorization for `Admin` and `Pharmacist`
- **Data Structures Focus:** Self-balancing C# **AVL Tree** (`Pharmacy.Domain/Search/AvlTree.cs`) for exact normalized product-name and alias lookup in **O(log n)**, rebuilt from committed SQL Server records at startup and synced after catalogue mutations. Barcode search uses SQL Server's unique filtered index; partial-text and category searches use SQL Server queries.

## Prerequisites

- [.NET 10 SDK](https://dotnet.microsoft.com/)
- [Node.js 20+ LTS](https://nodejs.org/) & npm
- Microsoft SQL Server 2025 (or SQL Server Express / Developer container)

## Local Setup & Run Instructions

### 1. Environment Configuration

The development profile uses Windows authentication with `(localdb)\MSSQLLocalDB`. For another SQL Server instance, override `ConnectionStrings:PharmacyDb` in your development configuration.

### 2. Database Setup

Start LocalDB using the same Windows account that will run the API:

```powershell
sqllocaldb start MSSQLLocalDB
```

On startup EF Core creates `PharmacyManagementDb` if needed and applies the migrations. The development profile also seeds fictional demo data.

When `Pharmacy:SeedDemoData` is enabled and the standard pharmacist account and starter catalogue are present, the API seeds sales covering the most recent 14 Cairo calendar days, including today. This runs once per database. The sales have matching payments and stock movements on dedicated historical lots.

The demo catalog adds 3,340 medicine products across 259 generic names, with multiple strengths, dosage forms, and pack sizes. With `Pharmacy:SeedDemoData=true`, restarting the API adds missing demo products and gives previously unstocked demo products an opening batch. Existing batches keep their quantities and status.

In a database with the standard demo accounts, each pack size starts with a batch and a matching receipt. Roughly 5% start with 1–8 packs, which appear in the low-stock report at its default threshold of 10. The other packs start with 12–60. Search for `Cetirizine 10 mg` to see the variants or `Cetirizine 10 mg tablet 10 tablets` to find a specific pack by exact alias. The purchase order and prescription forms also let you search the full catalog. The catalog uses fictional products, pack sizes, prices, barcodes, and demo classifications for application testing.

### 3. Start Backend API

```bash
cd backend
dotnet restore
dotnet run --project Pharmacy.Api
```

The development API listens on `http://localhost:5145`.

### 4. Start Frontend Web App

```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` and proxies `/api/v1` to the backend (same-origin cookie session).

## Hosting the frontend and API separately

Build the frontend with `npm run build` from `frontend` and deploy `frontend/dist`. The build reads `VITE_API_URL` from `frontend/.env.production` and sends both API and antiforgery requests to that HTTPS address.

On Vercel, set the project's Root Directory to `frontend`. The `vercel.json` in that directory serves the React app when someone opens or refreshes a route such as `/login`.

If the frontend has a different origin from the API, set `Pharmacy__FrontendOrigin` on the API host to the frontend's HTTPS origin, for example `https://pharmacy.example.com`, then restart the API. If the sites are on unrelated domains and the browser blocks third-party cookies, use a same-site domain setup or serve the API through a same-origin reverse proxy.

## Fictional Demo Accounts (Development Only)

When `Pharmacy:SeedDemoData=true`, `DatabaseSeeder` creates strictly fictional staff accounts:

| Role | Username | Demo Password |
|---|---|---|
| Admin | `demo.admin` | `AdminDemo#2026` |
| Admin (second account) | `demo.admin2` | `AdminDemo#2026` |
| Pharmacist (includes cashier duties) | `demo.pharmacist` | `PharmDemo#2026` |
| Pharmacist | `demo.inventory` | `InvDemo#2026` |

## Running Tests

### Backend (xUnit)
```bash
cd backend
dotnet test
```

### Frontend (Vitest + React Testing Library)
```bash
cd frontend
npm test
```

## Demonstrating the AVL Tree O(log n) Search

1. Sign in as any role and open **Product Search & Catalogue**.
2. Choose **Exact Name / Alias (AVL Tree O(log n))** and search `paracetamol 500` (returns both Panadol Extra and Panadol Advance via duplicate-key mapping) or `Panadol Extra 500 mg tablet`. The banner displays exact comparison count, tree height, and indexed key count.
3. Click **Run AVL O(log n) Benchmark** (calls `GET /api/v1/products/avl-demo?datasetSize=1000`) to compare sorted, reverse-sorted, and randomized insertion orders.
4. Run `dotnet test --filter AvlTreeTests` to verify LL/RR/LR/RL rotations, duplicate keys, deletion, and height bounds.

## Documented Scope & Limitations

- Educational database-course prototype; fictional data only; not for clinical or production pharmacy use.
- Direct atomic checkout with one `cash` or `card` payment per sale; no tax, discounts, split tender, or report export.
- No external integrations (e-prescriptions, payment gateways, insurers, or multi-branch sync).
- See `docs/DECISIONS.md` for how minor cross-document specification ambiguities were resolved consistently.
