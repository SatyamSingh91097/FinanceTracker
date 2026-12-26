# Architecture

## 1. High-level view

```
 Browser (Angular 18 SPA)
   │  HTTPS, JSON, Bearer JWT
   ▼
 nginx (static files + /api reverse proxy)  ──►  ASP.NET Core 8 API  ──►  SQL Server
                                                   │   ├─ BackgroundService: recurring + reminders
                                                   │   ├─ SMTP (MailKit)
                                                   │   └─ File storage (local disk → blob in cloud)
```

### Clean Architecture layers (backend)

| Layer | Contains | Depends on |
|---|---|---|
| **Domain** | Entities, enums, `Roles`/`Policies`, small domain logic (`RecurringTransaction.CalculateNext`, `Budget.GetDateRange`) | nothing |
| **Application** | One service per feature (`Features/*`), DTO records, FluentValidation validators, ports (`IAppDbContext`, `ITokenService`, `IEmailSender`, `IFileStorage`, `IReportExporter`, `ITransactionCsvService`) | Domain, EF Core abstractions |
| **Infrastructure** | `AppDbContext` + configurations, audit/soft-delete interceptor, JWT & PBKDF2 hashing, MailKit, QuestPDF/ClosedXML/CsvHelper, `RecurringTransactionWorker`, `DbSeeder` | Application |
| **API** | Thin controllers, `ExceptionHandlingMiddleware`, `ValidationFilter`, `CurrentUserService`, auth policies, rate limiting, versioning, Swagger | Infrastructure (composition root) |

**Trade-offs chosen**

* **Services instead of MediatR/CQRS.** Fewer moving parts and easy to follow. Each service is small and focused, and moving to MediatR later is mechanical if you need pipeline behaviours.
* **`IAppDbContext` instead of a repository per entity.** EF Core already is a unit of work plus repositories. Application keeps LINQ projections (fast, no over-fetching) and tests use the InMemory provider.
* **Manual mapping instead of AutoMapper.** DTOs are produced directly in LINQ `Select` projections, which SQL translates. That gives compile-time safety and no hidden reflection.
* **FluentValidation through a global `ValidationFilter`**, because the old `FluentValidation.AspNetCore` auto-validation is deprecated.

### Frontend structure

```
src/app/
  core/        models, API clients, AuthService, interceptors (auth refresh, error toasts), guards,
               theme, preferences, user-context (Admin/Accountant "books of" picker), utils
  shared/      page header, empty/error/skeleton states, KPI card, confirm dialog, money/date pipes
  layout/      shell: responsive sidenav, top bar, notifications badge, user menu
  features/    auth · dashboard · transactions · accounts · categories · budgets · recurring ·
               reports · notifications · settings · admin · errors   (all lazy-loaded)
```

* Standalone components, `OnPush` everywhere, **signals** for state and **RxJS** for HTTP streams.
* **Angular Material 3** over Tailwind + PrimeNG: one design language, first-class accessibility (focus traps, ARIA, keyboard support), and a theme API that suits light/dark switching. Custom `--ft-*` CSS tokens cover spacing, radius, elevation and colours.
* Charts: **ng2-charts / Chart.js**. Lightweight, tree-shakable, theme-aware.

---

## 2. Database schema (ER)

```mermaid
erDiagram
  Users ||--o| UserSettings : has
  Users ||--o{ RefreshTokens : has
  Users ||--o{ PasswordResetTokens : has
  Users ||--o{ Accounts : owns
  Users ||--o{ Categories : owns
  Users ||--o{ Transactions : owns
  Users ||--o{ Budgets : owns
  Users ||--o{ RecurringTransactions : owns
  Users ||--o{ Notifications : receives
  Users ||--o{ DashboardShares : "owner / viewer"
  Accounts ||--o{ Transactions : contains
  Categories ||--o{ Categories : "parent of"
  Categories ||--o{ Transactions : classifies
  Categories ||--o{ Budgets : limits
  Transactions ||--o{ Attachments : has
  RecurringTransactions ||--o{ Transactions : generates

  Users { guid Id PK; string Email; string NormalizedEmail UK; string PasswordHash; string Role; bool IsActive; int FailedLoginCount; datetime LockoutEndsAt }
  Accounts { guid Id PK; guid UserId FK; string Name; string Type; char3 Currency; decimal OpeningBalance; decimal CreditLimit; bool IsArchived }
  Categories { guid Id PK; guid UserId FK; guid ParentId FK; string Name; string Type; string Icon; string Color }
  Transactions { guid Id PK; guid UserId FK; guid AccountId FK; guid CategoryId FK; string Type; decimal Amount; date Date; string Description; guid RecurringTransactionId FK }
  Budgets { guid Id PK; guid UserId FK; guid CategoryId FK; decimal Amount; string Period; int Year; int Month; int AlertThresholdPercent; int LastAlertLevel }
  RecurringTransactions { guid Id PK; string Frequency; int Interval; date StartDate; date EndDate; date NextRunDate; bool AutoCreate; int ReminderDaysBefore }
  AuditLogs { guid Id PK; guid UserId; string Action; string EntityName; string EntityId; json OldValues; json NewValues; datetime Timestamp }
```

**Conventions**
* Guid keys everywhere (no enumerable ids). `decimal(18,2)` for money. `date` for transaction dates (`DateOnly`). Enums stored as strings so the data is readable.
* Business tables inherit `AuditableEntity` (`CreatedAt/By`, `UpdatedAt/By`, `IsDeleted`, `DeletedAt`). **Soft delete** is applied by the interceptor plus global query filters, and unique indexes are filtered on `IsDeleted = 0`.
* **Balances are derived, not stored**: `OpeningBalance + Σincome − Σexpense`, so they can never drift from the ledger.
* Indexes: `Transactions(UserId, Date) INCLUDE (Amount, Type, CategoryId, AccountId)` covers the dashboard and list queries; there is also a unique `Budgets(UserId, CategoryId, Period, Year, Month)`.
* Check constraints: `Amount > 0` and `Month` between 1 and 12.
* All FKs are `Restrict` (SQL Server forbids multiple cascade paths, and financial history must not vanish by accident).

---

## 3. Authentication flow

```
Login ─► POST /auth/login ─► { accessToken (15 min JWT), refreshToken (random 512-bit, 7 days) }
          • password: PBKDF2 (ASP.NET Identity v3 hasher)
          • 5 failures → 15 min lockout; same error for unknown email vs wrong password
          • refresh token stored only as SHA-256 hash

Each API call ─► Authorization: Bearer <access>
401 ─► interceptor calls POST /auth/refresh once (single-flight), retries the request
          • rotation: old refresh token revoked, new one issued
          • reuse detection: presenting a revoked token revokes the user's whole token family
Logout ─► POST /auth/logout revokes the refresh token
Forgot ─► emailed one-time token (1 h, hashed at rest); reset revokes all sessions
Role change / deactivate ─► all refresh tokens revoked, so the next refresh picks up the new role
```

JWT claims: `sub`, `email`, `name`, `jti`, `role`. Policies:

| Policy | Roles |
|---|---|
| `AdminOnly` | Admin |
| `CanWrite` | Admin, Accountant, User |
| `CanViewReports` | Admin, Accountant, User |
| *(authenticated)* | dashboard, notifications, settings |

**Row-level ownership.** Every service calls `ICurrentUser.ResolveOwnerId(requestedUserId)`. A User is pinned to their own id; Admin and Accountant may pass `?userId=` to work on another person's books (the "Books of" picker in the UI). Viewers reach dashboards only through `DashboardShares`.

**Token storage trade-off (SPA).** The access token is kept **in memory only**. The refresh token sits in `localStorage` so a reload keeps the session; rotation plus reuse detection limits the damage if it is stolen. The stricter alternative is an `HttpOnly; Secure; SameSite=Strict` cookie for the refresh token. That needs same-site hosting (the nginx proxy already gives you that) plus CSRF handling for `/auth/refresh`. Switching means changing only `AuthController` and `AuthService`.

### RBAC matrix

| Feature | Admin | Accountant | User | Viewer |
|---|:-:|:-:|:-:|:-:|
| Own dashboard | ✓ | ✓ | ✓ | – |
| Shared dashboards (read-only) | ✓ | ✓ | ✓ | ✓ |
| Accounts / transactions / categories / budgets / recurring (own) | ✓ | ✓ | ✓ | – |
| …other users' books | ✓ | ✓ | – | – |
| Reports + PDF/Excel | ✓ | ✓ | own | – |
| Users, roles, audit logs, run scheduler | ✓ | – | – | – |

The Angular `roleGuard` and hidden menu items are UX only. The API enforces every rule on its own.

---

## 4. Cross-cutting concerns

* **Errors**: `ExceptionHandlingMiddleware` → RFC 7807 `ProblemDetails` with `traceId`. Validation errors come back as `ValidationProblemDetails` with camelCase field keys, which the Angular forms map onto controls.
* **Validation**: FluentValidation on the server and Reactive Forms validators on the client (same password rule on both sides).
* **Auditing**: one interceptor records Added/Modified/Deleted with before/after JSON (password hashes excluded), plus Login events.
* **Versioning**: URL segment `/api/v1/…` (Asp.Versioning).
* **Rate limiting**: 120 req/min per user globally; 10 req/min per IP on auth endpoints.
* **Logging**: Serilog to console and rolling files, with request logging.
* **Security headers**: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, HSTS outside development.
* **Budget alerts**: evaluated after every expense write. `LastAlertLevel` stops repeat spam (one warning, one exceeded per period) and resets if spending drops.
* **Recurring engine**: hourly, idempotent, catches up missed occurrences (capped), anchors month-end dates (31 Jan → 28 Feb → 31 Mar), and sends "bill due" reminders N days ahead.

## 5. Scaling notes

* Run the scheduler on one node: set `Scheduler__Enabled=false` on all but one instance, or move it to Hangfire/Quartz with a distributed lock. `ProcessDueAsync` is already idempotent.
* Attachments: implement `IFileStorage` for Azure Blob or S3. Nothing else changes.
* Notifications: the unread badge polls every 60 s. Swap in SignalR for push.
* Multi-currency conversion and multi-tenancy (organisations) are deliberately out of scope for v1. `Account.Currency` is already stored, and tenancy would add a `TenantId` plus a global query filter.
