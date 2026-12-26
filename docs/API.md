# API contract — v1

Base URL: `/api/v1` · JSON · enums as strings · dates `yyyy-MM-dd` · money as decimal numbers.
Auth: `Authorization: Bearer <accessToken>` unless marked 🌐 (anonymous).
Errors: RFC 7807 `ProblemDetails` → `{ title, status, traceId, errors?: { field: [msg] } }`.
`?userId=` (optional) on finance endpoints lets **Admin/Accountant** work on another user's data.

## Auth
| Method | Path | Body | Response |
|---|---|---|---|
| POST 🌐 | `/auth/register` | `{ fullName, email, password }` | `201 AuthResponse` |
| POST 🌐 | `/auth/login` | `{ email, password }` | `AuthResponse` · 401 invalid/locked |
| POST 🌐 | `/auth/refresh` | `{ refreshToken }` | `AuthResponse` (rotated) |
| POST 🌐 | `/auth/logout` | `{ refreshToken }` | 204 |
| POST 🌐 | `/auth/forgot-password` | `{ email }` | 202 (always) |
| POST 🌐 | `/auth/reset-password` | `{ email, token, newPassword }` | 204 |
| GET | `/auth/me` | | `UserDto` |

`AuthResponse = { accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt, user: UserDto }`
`UserDto = { id, fullName, email, role, isActive, createdAt, lastLoginAt }`
Password rule: 8+ chars, upper, lower, digit, symbol.

## Accounts — read: Admin/Accountant/User · write: same
| Method | Path | Notes |
|---|---|---|
| GET | `/accounts?includeArchived=false` | `AccountDto[]` |
| GET | `/accounts/{id}` | |
| POST | `/accounts` | `UpsertAccountRequest` → 201 |
| PUT | `/accounts/{id}` | |
| DELETE | `/accounts/{id}` | 409 if it has transactions (archive instead) |

`UpsertAccountRequest = { name, type: Bank|Cash|CreditCard|Wallet|Investment|Loan, currency: "INR", openingBalance, creditLimit?, color: "#RRGGBB", icon, isArchived }`
`AccountDto = Upsert + { id, currentBalance, transactionCount }`

## Categories
| GET `/categories?type=Income\|Expense` | two-level tree `CategoryDto[]` (`children`) |
|---|---|
| POST `/categories` · PUT `/categories/{id}` | `{ name, type, icon, color, parentId? }` (parent must be top-level, same type) |
| DELETE `/categories/{id}` | 409 if used by transactions or has children |

## Transactions
| Method | Path | Notes |
|---|---|---|
| GET | `/transactions` | Query: `page, pageSize (≤100), from, to, categoryId (includes sub-categories), accountId, type, search, minAmount, maxAmount, sortBy=date\|amount\|description, sortDir=asc\|desc` → `PagedResult<TransactionDto>` |
| GET | `/transactions/{id}` | |
| POST | `/transactions` | `{ accountId, categoryId, type, amount>0, date, description, notes? }` → 201; triggers budget alerts |
| PUT / DELETE | `/transactions/{id}` | delete = soft delete + audit |
| GET | `/transactions/export` | same filters → `text/csv` |
| POST | `/transactions/import` | multipart `file` (CSV: `Date,Type,Amount,Account,Category,Description,Notes`) → `{ imported, skipped, errors[] }` |
| POST | `/transactions/{id}/attachments` | multipart `file` (PNG/JPEG/WEBP/PDF ≤ 5 MB) → `AttachmentDto` |
| GET / DELETE | `/transactions/attachments/{attachmentId}` | download / remove |

`PagedResult<T> = { items, page, pageSize, totalCount, totalPages, hasNext, hasPrevious }`
`TransactionDto = { id, accountId, accountName, categoryId, categoryName, categoryColor, categoryIcon, type, amount, date, description, notes, recurringTransactionId, attachments[] }`

## Budgets
| GET `/budgets?year=2026&month=11` | that month's monthly budgets + the year's yearly budgets, each with `spent, remaining, percentUsed, status: ok\|warning\|exceeded` |
|---|---|
| POST · PUT `/budgets/{id}` | `{ categoryId (expense), amount, period: Monthly\|Yearly, year, month? (required for Monthly), alertThresholdPercent (1-100) }` · 409 on duplicate |
| DELETE `/budgets/{id}` | |

## Recurring
| GET `/recurring` | `RecurringTransactionDto[]` |
|---|---|
| POST · PUT `/recurring/{id}` | `{ accountId, categoryId, type, amount, description, frequency: Daily\|Weekly\|Monthly\|Yearly, interval (1-365), startDate, endDate?, autoCreate, reminderDaysBefore (0-30), isActive }` |
| POST `/recurring/{id}/skip` | skip the next occurrence |
| DELETE `/recurring/{id}` | |

## Dashboard (all roles; Viewers via shares)
| GET `/dashboard?from&to&ownerId` | `{ from, to, currency, kpis{ totalIncome, totalExpense, netFlow, totalBalance, savingsRate, incomeChangePercent, expenseChangePercent }, monthlyTrend[12]{label,income,expense}, categoryBreakdown[]{name,color,icon,amount,percent}, budgetVsActual[]{category,budget,actual}, recentTransactions[8] }` |
|---|---|
| GET `/dashboard/shares` | who I've shared with (CanWrite) |
| GET `/dashboard/shared-with-me` | dashboards I can view |
| POST `/dashboard/shares` | `{ viewerEmail }` |
| DELETE `/dashboard/shares/{id}` | owner or viewer can remove |

## Reports
| GET `/reports/summary?from&to&accountId` | `{ totals, savingsRate, transactionCount, byCategory[], byMonth[], byAccount[], topExpenses[10] }` (max range 5 years) |
|---|---|
| GET `/reports/export?from&to&format=pdf\|xlsx&accountId` | file download |

## Notifications (own only)
`GET /notifications?unreadOnly&page&pageSize` · `GET /notifications/unread-count` → `{ count }` · `POST /notifications/{id}/read` · `POST /notifications/read-all` · `DELETE /notifications/{id}`
Types: `BudgetWarning, BudgetExceeded, BillDue, RecurringCreated, System`.

## Settings (own)
`GET /settings` · `PUT /settings { currency, theme: System|Light|Dark, dateFormat, locale, emailNotifications, defaultBudgetAlertPercent }`
`PUT /settings/profile { fullName }` · `POST /settings/change-password { currentPassword, newPassword }` (revokes other sessions)

## Admin (Admin only)
| GET `/admin/stats` | `{ totalUsers, activeUsers, transactionsLast30Days, usersByRole }` |
|---|---|
| GET `/admin/users?page&search&role&isActive` | `PagedResult<UserDto>` |
| GET `/admin/users/{id}` | |
| POST `/admin/users` | `{ fullName, email, password, role }` |
| PUT `/admin/users/{id}` | `{ fullName, email, role, isActive }` (can't demote/deactivate self or the last admin) |
| PUT `/admin/users/{id}/role` | `{ role }` (revokes sessions) |
| DELETE `/admin/users/{id}` | soft delete + deactivate |
| GET `/admin/audit-logs?page&entityName&action&userId&from&to` | `PagedResult<AuditLogDto>` |
| POST `/admin/jobs/recurring/run` | run scheduler now → `{ transactionsCreated, remindersSent }` |
| GET `/users/lookup?search` | Admin **and** Accountant: `{ id, fullName, email, role }[]` for the "Books of" picker |

## Ops
`GET /health` 🌐 · Swagger UI at `/swagger` (Development or `Swagger__Enabled=true`).
Status codes: 200/201/202/204 · 400 validation · 401 · 403 · 404 · 409 conflict · 429 rate limited · 500 (with `traceId`).
