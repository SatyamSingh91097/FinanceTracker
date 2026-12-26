import { HttpClient, HttpContext } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '@env/environment';
import { catchError, finalize, firstValueFrom, map, Observable, of, shareReplay, throwError } from 'rxjs';
import { AuthResponse, Role, User } from '../models/models';
import { SKIP_AUTH, SKIP_ERROR_TOAST } from '../interceptors/http-context';

const REFRESH_KEY = 'ft.refreshToken';

/**
 * Session state.
 * - Access token: memory only (not readable by other tabs/XSS-persisted storage).
 * - Refresh token: localStorage so sessions survive reloads. Rotated on every use and the
 *   backend revokes the whole token family on reuse. Trade-off vs httpOnly cookie is in docs/ARCHITECTURE.md.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly api = `${environment.apiUrl}/auth`;

  private readonly _user = signal<User | null>(null);
  private accessToken: string | null = null;
  private refresh$: Observable<string> | null = null;

  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null);
  readonly role = computed<Role | null>(() => this._user()?.role ?? null);
  readonly canWrite = computed(() => ['Admin', 'Accountant', 'User'].includes(this.role() ?? ''));
  readonly canSeeAllData = computed(() => ['Admin', 'Accountant'].includes(this.role() ?? ''));

  getAccessToken(): string | null {
    return this.accessToken;
  }

  hasRole(...roles: Role[]): boolean {
    const r = this.role();
    return !!r && roles.includes(r);
  }

  /** Called once at startup (APP_INITIALIZER): silently restores the session from the refresh token. */
  async restoreSession(): Promise<void> {
    if (!localStorage.getItem(REFRESH_KEY)) return;
    await firstValueFrom(this.refreshAccessToken().pipe(catchError(() => of(null))));
  }

  login(email: string, password: string): Observable<User> {
    return this.http
      .post<AuthResponse>(`${this.api}/login`, { email, password }, { context: this.noAuthContext(true) })
      .pipe(map((r) => this.applySession(r)));
  }

  register(fullName: string, email: string, password: string): Observable<User> {
    return this.http
      .post<AuthResponse>(`${this.api}/register`, { fullName, email, password }, { context: this.noAuthContext(true) })
      .pipe(map((r) => this.applySession(r)));
  }

  forgotPassword(email: string): Observable<void> {
    return this.http.post<void>(`${this.api}/forgot-password`, { email }, { context: this.noAuthContext(true) });
  }

  resetPassword(email: string, token: string, newPassword: string): Observable<void> {
    return this.http.post<void>(`${this.api}/reset-password`, { email, token, newPassword }, { context: this.noAuthContext(true) });
  }

  /**
   * Single-flight refresh: concurrent 401s share one refresh request instead of
   * racing (which would trip the backend's reuse detection).
   */
  refreshAccessToken(): Observable<string> {
    if (this.refresh$) return this.refresh$;
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) return throwError(() => new Error('No refresh token'));

    this.refresh$ = this.http
      .post<AuthResponse>(`${this.api}/refresh`, { refreshToken }, { context: this.noAuthContext(true) })
      .pipe(
        map((r) => {
          this.applySession(r);
          return r.accessToken;
        }),
        catchError((err) => {
          this.clearSession();
          return throwError(() => err);
        }),
        finalize(() => (this.refresh$ = null)),
        shareReplay(1),
      );
    return this.refresh$;
  }

  logout(redirect = true): void {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (refreshToken) {
      this.http.post(`${this.api}/logout`, { refreshToken }, { context: this.noAuthContext(true) }).subscribe({ error: () => void 0 });
    }
    this.clearSession();
    if (redirect) this.router.navigate(['/auth/login']);
  }

  /** Updates cached profile after the user edits their name. */
  patchUser(user: User): void {
    this._user.set(user);
  }

  private applySession(r: AuthResponse): User {
    this.accessToken = r.accessToken;
    localStorage.setItem(REFRESH_KEY, r.refreshToken);
    this._user.set(r.user);
    return r.user;
  }

  private clearSession(): void {
    this.accessToken = null;
    localStorage.removeItem(REFRESH_KEY);
    this._user.set(null);
  }

  private noAuthContext(skipToast = false): HttpContext {
    const ctx = new HttpContext().set(SKIP_AUTH, true);
    return skipToast ? ctx.set(SKIP_ERROR_TOAST, true) : ctx;
  }
}
