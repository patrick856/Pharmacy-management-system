# Pharmacy Management System

College database-course community pharmacy management system implementing the complete baseline specification in `docs/`.

## Architecture & Stack

- **Frontend:** React 19.3, TypeScript, Vite, CSS Modules & shared CSS variables (`frontend/`)
- **Backend:** C# 14, ASP.NET Core Web API on .NET 10 LTS, EF Core 10 (`backend/`)
- **Database:** Microsoft SQL Server 2025 (`database/seed/01_schema_sqlserver2025.sql` + EF Core DbContext)
- **Authentication & Security:** Secure cookie sessions (`HttpOnly`, `SameSite=Lax`, `Secure` outside local HTTP), anti-forgery tokens (`X-CSRF-TOKEN`), and server-side role authorization for `Admin`, `Pharmacist`, and `Inventory`
- **Data Structures Focus:** Self-balancing C# **AVL Tree** (`Pharmacy.Domain/Search/AvlTree.cs`) for exact normalized product-name and alias lookup in **O(log n)**, rebuilt from committed SQL Server records at startup and synced after catalogue mutations. Barcode search uses SQL Server's unique filtered index; partial-text and category searches use SQL Server queries.

## Prerequisites

- [.NET 10 SDK](https://dotnet.microsoft.com/)
- [Node.js 20+ LTS](https://nodejs.org/) & npm
- Microsoft SQL Server 2025 (or SQL Server Express / Developer container)

## Local Setup & Run Instructions

### 1. Environment Configuration

Copy `.env.example` to `.env` (or configure `backend/Pharmacy.Api/appsettings.Development.json` / `dotnet user-secrets`) with your local SQL Server connection string. Never commit real credentials.

### 2. Database Setup

Create an empty database named `PharmacyManagementDb`, then start the API. EF Core applies the checked-in initial migration automatically. The same schema script is embedded in that migration and remains available for a manual setup:
```bash
sqlcmd -S localhost,1433 -U sa -P "<YOUR_PASSWORD>" -d PharmacyManagementDb -i database/seed/01_schema_sqlserver2025.sql
```

To create and seed the demo database automatically on first start, set `Pharmacy:SeedDemoData=true` in `appsettings.Development.json`. Schema changes are applied through EF Core migrations; do not use `EnsureCreated` for a migrated database.
```bash
cd backend
dotnet run --project Pharmacy.Api
```

### 3. Start Backend API

```bash
cd backend
dotnet restore
dotnet run --project Pharmacy.Api
```

Backend runs on `http://localhost:5145` (and `https://localhost:7145`).

### 4. Start Frontend Web App

```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` and proxies `/api/v1` to the backend (same-origin cookie session).

## Fictional Demo Accounts (Development Only)

When `Pharmacy:SeedDemoData=true`, `DatabaseSeeder` creates strictly fictional staff accounts:

| Role | Username | Demo Password |
|---|---|---|
| Admin | `demo.admin` | `AdminDemo#2026` |
| Admin (2nd account for dual-control quarantine release) | `demo.admin2` | `AdminDemo#2026` |
| Pharmacist (includes cashier duties) | `demo.pharmacist` | `PharmDemo#2026` |
| Inventory | `demo.inventory` | `InvDemo#2026` |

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
