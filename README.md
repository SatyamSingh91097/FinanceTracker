# Finance Tracker — Personal & Business Wealth Management Platform

![.NET 8](https://img.shields.io/badge/.NET-8.0-512BD4?style=flat-square&logo=dotnet)
![Angular 18](https://img.shields.io/badge/Angular-18-DD0031?style=flat-square&logo=angular)
![SQL Server](https://img.shields.io/badge/SQL%20Server-2022-CC2927?style=flat-square&logo=microsoftsqlserver)
![Material 3](https://img.shields.io/badge/Angular%20Material-M3-4F46E5?style=flat-square)
![Architecture](https://img.shields.io/badge/Architecture-Clean%20Architecture-059669?style=flat-square)

**Finance Tracker** is a production-ready, full-stack personal and business finance management platform built with **Angular 18** (Standalone Components, Signals, Material 3, Chart.js) on the frontend, **ASP.NET Core 8 Web API** (Clean Architecture, EF Core Code-First, FluentValidation) on the backend, and **SQL Server** for persistence.

It includes interactive 3D-inspired Light/Dark/System themes, multi-role RBAC (`Admin`, `Accountant`, `User`, `Viewer`), derived live account balances, two-level category trees, bulk CSV import/export, receipt attachments, anti-spam budget alerts, an hourly recurring-transaction engine, PDF/Excel executive reporting, and tamper-evident JSON-diff audit logs.

---

## Key Highlights

| Area | Capabilities |
| :--- | :--- |
| **Security & RBAC** | 15-min in-memory JWT + 7-day rotating SHA-256 refresh tokens with reuse detection, account lockout (5 failed attempts), per-user & per-IP rate limiting, row-level ownership isolation, and 4 roles (`Admin`, `Accountant`, `User`, `Viewer`) |
| **Executive Dashboard** | Real-time KPI cards (Income, Expenses, Net Balance, Savings Rate), 12-month cashflow trend line, category spending donut, Budget vs. Actual bar chart, and read-only shared dashboard switcher |
| **Accounts & Categories** | 6 account types (`Bank`, `Cash`, `CreditCard`, `Wallet`, `Investment`, `Loan`) with live derived balances, credit-limit utilization bars, safe archiving, and 2-level parent/child category trees |
| **Transactions & CSV** | Multi-filter search, server-side sorting, receipt/invoice uploads (`PNG`/`JPEG`/`WEBP`/`PDF` ≤ 5 MB), bulk CSV import (up to 5,000 rows), and filtered CSV export (up to 50,000 rows) |
| **Budgets & Alerts** | Monthly/Yearly category caps with automatic sub-category rollup and a non-spam alert state machine (`80% Warning`, `100% Exceeded`) |
| **Recurring Engine** | Daily/Weekly/Monthly/Yearly schedules with month-end anchor preservation, bill-due reminders, skip-next action, and an idempotent hourly background worker |
| **Reports & Exports** | Category, monthly, account, and top-10 expense analytics over custom ranges (up to 5 years) with one-click **PDF (QuestPDF)** and multi-sheet **Excel (ClosedXML `.xlsx`)** exports |
| **Admin & Audit Trail** | User/role governance, manual scheduler trigger, and automatic before/after JSON diff `AuditLogs` across all domain entities |

---

## Repository Structure

```text
FinanceTracker/
├── backend/
│   ├── src/
│   │   ├── FinanceTracker.Domain            # Entities, enums, role constants, recurrence math (zero deps)
│   │   ├── FinanceTracker.Application       # Feature services, DTOs, FluentValidation, interfaces
│   │   ├── FinanceTracker.Infrastructure    # EF Core, JWT, SMTP, file storage, QuestPDF, ClosedXML, scheduler, seed
│   │   └── FinanceTracker.API               # Controllers (/api/v1), middleware, Swagger, health checks, SPA fallback
│   └── tests/FinanceTracker.UnitTests       # xUnit + FluentAssertions + EF InMemory unit tests
├── frontend/
│   └── src/app/{core,shared,layout,features} # Angular 18 Standalone + Signals + Material 3 SPA
├── docs/
│   ├── ARCHITECTURE.md                      # Clean Architecture layers, ER conventions, JWT & RBAC flow
│   ├── API.md                               # /api/v1 REST contract reference
│   └── FinanceTracker_User_Manual.pdf       # Client-ready visual manual & system blueprint
├── postman/                                 # Postman collection with automatic token handling
├── docker-compose.yml                       # SQL Server 2022 + API + nginx SPA stack
└── start-lan.ps1                            # Windows single-origin LAN hosting helper script
```

---

## Quick Start

### Option 1: Docker Compose (Recommended for Containers)

```bash
cp .env.example .env          # Customize SA_PASSWORD and JWT_SECRET
docker compose up --build
```

- **Web App:** <http://localhost:4200>
- **Swagger UI:** <http://localhost:5180/swagger>
- **Health Check:** <http://localhost:5180/health>

---

### Option 2: Local Development (Windows / macOS / Linux)

#### Prerequisites
- [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0)
- [Node.js 20+](https://nodejs.org/) and `npm`
- SQL Server 2019+ (Developer / Express / LocalDB, or `docker compose up db`)

#### 1. Backend API
```bash
cd backend
dotnet user-secrets --project src/FinanceTracker.API set "ConnectionStrings:DefaultConnection" "Server=.;Database=FinanceTrackerDb;Trusted_Connection=True;TrustServerCertificate=True"
dotnet user-secrets --project src/FinanceTracker.API set "Jwt:Secret" "replace-with-a-random-secret-at-least-32-chars"

dotnet restore
dotnet run --project src/FinanceTracker.API
```
> Swagger UI runs at `http://localhost:5180/swagger` and health check at `http://localhost:5180/health`.

#### 2. Frontend SPA
```bash
cd frontend
npm install
npm start
```
> Opens on `http://localhost:4200` and talks to `http://localhost:5180/api/v1` (configured in `src/environments/environment.development.ts`).

---

### Option 3: Single-Origin Windows LAN Hosting

To serve the production Angular bundle directly from the ASP.NET Core Kestrel server on one port across your local Wi-Fi/LAN:

```powershell
.\start-lan.ps1 -RebuildFrontend
```

This compiles Angular (`apiUrl: '/api/v1'`) into `backend/src/FinanceTracker.API/wwwroot`, binds Kestrel to `0.0.0.0:5180`, and prints the exact LAN URL for connected devices.

---

## Testing

```bash
# Backend unit & integration tests
cd backend && dotnet test

# Frontend unit tests (Karma + Jasmine)
cd frontend && npm test
```

---

## Documentation

- **System Architecture & ER Design:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **REST API Reference:** [docs/API.md](docs/API.md)
- **Client User Manual (PDF):** [docs/FinanceTracker_User_Manual.pdf](docs/FinanceTracker_User_Manual.pdf)

---

## Configuration Reference

| Key (`appsettings.json` / Env Var) | Default | Description |
| :--- | :--- | :--- |
| `ConnectionStrings:DefaultConnection` | Local SQL Server | Database connection string |
| `Jwt:Secret` | Dev placeholder | **Required in production** (32+ bytes) |
| `Jwt:AccessTokenMinutes` / `RefreshTokenDays` | `15` / `7` | Token lifetimes |
| `App:ClientUrl` | `http://localhost:4200` | Base URL for password-reset email links |
| `Cors:AllowedOrigins` | `["http://localhost:4200"]` | Allowed frontend origins when decoupled |
| `Smtp:Host` / `Port` / `Username` | Empty | When empty, emails log to console/file |
| `Storage:LocalPath` | `App_Data/uploads` | Receipt upload directory (`IFileStorage`) |
| `Scheduler:Enabled` / `IntervalMinutes` | `true` / `60` | Background recurring bill processor |
| `Seed:DemoData` | `true` | Seeds sample accounts, categories, and 6 months of ledger data |
| `Swagger:Enabled` | `false` (`true` in Dev) | Enables `/swagger` endpoint |

---

## Production Checklist
- [ ] Generate and apply EF Core migrations (`dotnet ef migrations add InitialCreate`)
- [ ] Set `Jwt__Secret`, database connection string, and SMTP credentials via a secret manager
- [ ] Set `Seed__DemoData=false` and rotate the initial Admin password immediately on first login
- [ ] Terminate HTTPS (TLS) at a reverse proxy/load balancer (`Nginx`, `IIS`, `Caddy`, or Cloud LB)
- [ ] Configure cloud blob/object storage (`IFileStorage`) and single-instance scheduler execution
