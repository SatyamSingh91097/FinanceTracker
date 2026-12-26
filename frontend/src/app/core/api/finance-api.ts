import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { environment } from '@env/environment';
import { Observable, tap } from 'rxjs';
import {
  Account, AppNotification, Budget, Category, Dashboard, ImportResult, PagedResult, RecurringTransaction, Report,
  Share, Transaction, TransactionQuery, TransactionType, UpsertAccount, UpsertBudget, UpsertCategory, UpsertRecurring,
  UpsertTransaction,
} from '../models/models';
import { toParams, UserContextService } from '../services/user-context.service';

const API = environment.apiUrl;

/** Base with the user-context (?userId) applied to every call. */
abstract class ScopedApi {
  protected readonly http = inject(HttpClient);
  protected readonly ctx = inject(UserContextService);
  protected params(extra: object = {}): HttpParams {
    return this.ctx.apply(toParams(extra));
  }
}

@Injectable({ providedIn: 'root' })
export class AccountsApi extends ScopedApi {
  list(includeArchived = false): Observable<Account[]> {
    return this.http.get<Account[]>(`${API}/accounts`, { params: this.params({ includeArchived }) });
  }
  create(body: UpsertAccount): Observable<Account> {
    return this.http.post<Account>(`${API}/accounts`, body, { params: this.params() });
  }
  update(id: string, body: UpsertAccount): Observable<Account> {
    return this.http.put<Account>(`${API}/accounts/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${API}/accounts/${id}`);
  }
}

@Injectable({ providedIn: 'root' })
export class CategoriesApi extends ScopedApi {
  tree(type?: TransactionType): Observable<Category[]> {
    return this.http.get<Category[]>(`${API}/categories`, { params: this.params({ type }) });
  }
  create(body: UpsertCategory): Observable<Category> {
    return this.http.post<Category>(`${API}/categories`, body, { params: this.params() });
  }
  update(id: string, body: UpsertCategory): Observable<Category> {
    return this.http.put<Category>(`${API}/categories/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${API}/categories/${id}`);
  }
}

@Injectable({ providedIn: 'root' })
export class TransactionsApi extends ScopedApi {
  list(q: TransactionQuery): Observable<PagedResult<Transaction>> {
    return this.http.get<PagedResult<Transaction>>(`${API}/transactions`, { params: this.params(q) });
  }
  create(body: UpsertTransaction): Observable<Transaction> {
    return this.http.post<Transaction>(`${API}/transactions`, body, { params: this.params() });
  }
  update(id: string, body: UpsertTransaction): Observable<Transaction> {
    return this.http.put<Transaction>(`${API}/transactions/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${API}/transactions/${id}`);
  }
  exportCsv(q: TransactionQuery): Observable<Blob> {
    return this.http.get(`${API}/transactions/export`, { params: this.params({ ...q, page: undefined, pageSize: undefined }), responseType: 'blob' });
  }
  importCsv(file: File): Observable<ImportResult> {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<ImportResult>(`${API}/transactions/import`, form, { params: this.params() });
  }
  uploadAttachment(transactionId: string, file: File) {
    const form = new FormData();
    form.append('file', file);
    return this.http.post(`${API}/transactions/${transactionId}/attachments`, form);
  }
  downloadAttachment(attachmentId: string): Observable<Blob> {
    return this.http.get(`${API}/transactions/attachments/${attachmentId}`, { responseType: 'blob' });
  }
  deleteAttachment(attachmentId: string): Observable<void> {
    return this.http.delete<void>(`${API}/transactions/attachments/${attachmentId}`);
  }
}

@Injectable({ providedIn: 'root' })
export class BudgetsApi extends ScopedApi {
  list(year: number, month?: number | null): Observable<Budget[]> {
    return this.http.get<Budget[]>(`${API}/budgets`, { params: this.params({ year, month }) });
  }
  create(body: UpsertBudget): Observable<Budget> {
    return this.http.post<Budget>(`${API}/budgets`, body, { params: this.params() });
  }
  update(id: string, body: UpsertBudget): Observable<Budget> {
    return this.http.put<Budget>(`${API}/budgets/${id}`, body);
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${API}/budgets/${id}`);
  }
}

@Injectable({ providedIn: 'root' })
export class DashboardApi extends ScopedApi {
  /** ownerId overrides the user context (used by Viewers picking a shared dashboard). */
  get(from?: string | null, to?: string | null, ownerId?: string | null): Observable<Dashboard> {
    const owner = ownerId ?? this.ctx.effectiveUserId();
    return this.http.get<Dashboard>(`${API}/dashboard`, { params: toParams({ from, to, ownerId: owner }) });
  }
  myShares(): Observable<Share[]> {
    return this.http.get<Share[]>(`${API}/dashboard/shares`);
  }
  sharedWithMe(): Observable<Share[]> {
    return this.http.get<Share[]>(`${API}/dashboard/shared-with-me`);
  }
  share(viewerEmail: string): Observable<Share> {
    return this.http.post<Share>(`${API}/dashboard/shares`, { viewerEmail });
  }
  unshare(id: string): Observable<void> {
    return this.http.delete<void>(`${API}/dashboard/shares/${id}`);
  }
}

@Injectable({ providedIn: 'root' })
export class ReportsApi extends ScopedApi {
  summary(from: string, to: string, accountId?: string | null): Observable<Report> {
    return this.http.get<Report>(`${API}/reports/summary`, { params: this.params({ from, to, accountId }) });
  }
  export(from: string, to: string, format: 'pdf' | 'xlsx', accountId?: string | null): Observable<Blob> {
    return this.http.get(`${API}/reports/export`, { params: this.params({ from, to, format, accountId }), responseType: 'blob' });
  }
}

@Injectable({ providedIn: 'root' })
export class RecurringApi extends ScopedApi {
  list(): Observable<RecurringTransaction[]> {
    return this.http.get<RecurringTransaction[]>(`${API}/recurring`, { params: this.params() });
  }
  create(body: UpsertRecurring): Observable<RecurringTransaction> {
    return this.http.post<RecurringTransaction>(`${API}/recurring`, body, { params: this.params() });
  }
  update(id: string, body: UpsertRecurring): Observable<RecurringTransaction> {
    return this.http.put<RecurringTransaction>(`${API}/recurring/${id}`, body);
  }
  skip(id: string): Observable<RecurringTransaction> {
    return this.http.post<RecurringTransaction>(`${API}/recurring/${id}/skip`, {});
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${API}/recurring/${id}`);
  }
}

@Injectable({ providedIn: 'root' })
export class NotificationsApi {
  private readonly http = inject(HttpClient);
  readonly unread = signal(0);

  list(unreadOnly = false, page = 1, pageSize = 20): Observable<PagedResult<AppNotification>> {
    return this.http.get<PagedResult<AppNotification>>(`${API}/notifications`, { params: toParams({ unreadOnly, page, pageSize }) });
  }
  unreadCount(): Observable<{ count: number }> {
    return this.http.get<{ count: number }>(`${API}/notifications/unread-count`).pipe(tap((r) => this.unread.set(r.count)));
  }
  markRead(id: string): Observable<void> {
    return this.http.post<void>(`${API}/notifications/${id}/read`, {}).pipe(tap(() => this.unread.update((n) => Math.max(0, n - 1))));
  }
  markAllRead(): Observable<void> {
    return this.http.post<void>(`${API}/notifications/read-all`, {}).pipe(tap(() => this.unread.set(0)));
  }
  delete(id: string): Observable<void> {
    return this.http.delete<void>(`${API}/notifications/${id}`).pipe(tap(() => this.unreadCount().subscribe({ error: () => void 0 })));
  }
}
