import { HttpClient, HttpContext } from '@angular/common/http';
import { effect, inject, Injectable, signal } from '@angular/core';
import { environment } from '@env/environment';
import { map, Observable, tap } from 'rxjs';
import { SKIP_ERROR_TOAST } from '../interceptors/http-context';
import { Settings, ThemePreference, User } from '../models/models';
import { AuthService } from './auth.service';
import { ThemeService } from './theme.service';

const DEFAULTS: Settings = {
  currency: 'INR', theme: 'System', dateFormat: 'dd/MM/yyyy', locale: 'en-IN', emailNotifications: true, defaultBudgetAlertPercent: 80,
};

/** Caches the signed-in user's settings (currency, date format…) for pipes and forms. */
@Injectable({ providedIn: 'root' })
export class PreferencesService {
  private readonly http = inject(HttpClient);
  private readonly theme = inject(ThemeService);
  private readonly auth = inject(AuthService);
  private readonly api = `${environment.apiUrl}/settings`;

  readonly settings = signal<Settings>({ ...DEFAULTS });
  private loadedForUserId: string | null = null;

  constructor() {
    effect(() => {
      const userId = this.auth.user()?.id ?? null;
      if (userId !== this.loadedForUserId) {
        this.loadedForUserId = userId;
        if (!userId) this.settings.set({ ...DEFAULTS });
      }
    }, { allowSignalWrites: true });
  }

  load(): Observable<Settings> {
    return this.http.get<Settings>(this.api).pipe(
      map((s) => this.reconcileThemeOnLoad(s)),
      tap((s) => this.settings.set(s)),
    );
  }

  save(s: Settings): Observable<Settings> {
    return this.http.put<Settings>(this.api, s).pipe(
      tap((saved) => {
        this.settings.set(saved);
        this.theme.set(saved.theme, true);
      }),
    );
  }

  /** Persists a quick theme toggle from the topbar or settings toggle without resetting other preferences. */
  setTheme(pref: ThemePreference): void {
    const next = { ...this.settings(), theme: pref };
    this.settings.set(next);
    if (!this.auth.isAuthenticated()) return;
    this.http.put<Settings>(this.api, next, { context: new HttpContext().set(SKIP_ERROR_TOAST, true) }).subscribe({
      next: (saved) => this.settings.set(saved),
      error: () => void 0,
    });
  }

  updateProfile(fullName: string): Observable<User> {
    return this.http.put<User>(`${this.api}/profile`, { fullName });
  }

  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http.post<void>(`${this.api}/change-password`, { currentPassword, newPassword });
  }

  private reconcileThemeOnLoad(s: Settings): Settings {
    const current = this.theme.preference();
    // Never overwrite an active browser theme choice (e.g. Dark Mode toggled before login or on another account)
    // with a different server default when navigating, reloading, or switching accounts.
    if (this.theme.hasLocalChoice()) {
      if (current !== s.theme) {
        const synced = { ...s, theme: current };
        this.http.put<Settings>(this.api, synced, { context: new HttpContext().set(SKIP_ERROR_TOAST, true) }).subscribe({
          next: (saved) => this.settings.set(saved),
          error: () => void 0,
        });
        return synced;
      }
      return s;
    }
    this.theme.set(s.theme, false);
    return s;
  }
}
