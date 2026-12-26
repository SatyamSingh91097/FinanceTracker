import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '@env/environment';
import { Observable } from 'rxjs';
import { AdminStats, AuditLog, PagedResult, Role, User, UserLookup } from '../models/models';
import { toParams } from '../services/user-context.service';

const API = environment.apiUrl;

export interface AdminUserQuery { page?: number; pageSize?: number; search?: string | null; role?: Role | null; isActive?: boolean | null; }
export interface AuditQuery { page?: number; pageSize?: number; entityName?: string | null; action?: string | null; from?: string | null; to?: string | null; }

@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);

  stats(): Observable<AdminStats> {
    return this.http.get<AdminStats>(`${API}/admin/stats`);
  }
  users(q: AdminUserQuery): Observable<PagedResult<User>> {
    return this.http.get<PagedResult<User>>(`${API}/admin/users`, { params: toParams(q) });
  }
  createUser(body: { fullName: string; email: string; password: string; role: Role }): Observable<User> {
    return this.http.post<User>(`${API}/admin/users`, body);
  }
  updateUser(id: string, body: { fullName: string; email: string; role: Role; isActive: boolean }): Observable<User> {
    return this.http.put<User>(`${API}/admin/users/${id}`, body);
  }
  changeRole(id: string, role: Role): Observable<User> {
    return this.http.put<User>(`${API}/admin/users/${id}/role`, { role });
  }
  deleteUser(id: string): Observable<void> {
    return this.http.delete<void>(`${API}/admin/users/${id}`);
  }
  auditLogs(q: AuditQuery): Observable<PagedResult<AuditLog>> {
    return this.http.get<PagedResult<AuditLog>>(`${API}/admin/audit-logs`, { params: toParams(q) });
  }
  runRecurringJob(): Observable<{ transactionsCreated: number; remindersSent: number }> {
    return this.http.post<{ transactionsCreated: number; remindersSent: number }>(`${API}/admin/jobs/recurring/run`, {});
  }
  /** Available to Admin and Accountant. */
  lookup(search?: string): Observable<UserLookup[]> {
    return this.http.get<UserLookup[]>(`${API}/users/lookup`, { params: toParams({ search }) });
  }
}
