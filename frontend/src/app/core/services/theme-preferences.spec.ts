import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { environment } from '@env/environment';
import { Settings, User } from '../models/models';
import { AuthService } from './auth.service';
import { PreferencesService } from './preferences.service';
import { ThemeService } from './theme.service';
import { UserContextService } from './user-context.service';

describe('ThemeService, PreferencesService & UserContextService', () => {
  let httpMock: HttpTestingController;
  const currentUser = signal<User | null>(null);
  const authStub = {
    user: currentUser.asReadonly(),
    isAuthenticated: () => currentUser() !== null,
    canSeeAllData: () => ['Admin', 'Accountant'].includes(currentUser()?.role ?? ''),
  };

  beforeEach(() => {
    localStorage.removeItem('ft.theme');
    localStorage.removeItem('ft.theme.override');
    currentUser.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authStub },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.removeItem('ft.theme');
    localStorage.removeItem('ft.theme.override');
    document.documentElement.classList.remove('dark');
  });

  it('preserves pre-login Dark mode toggle when server settings return System', () => {
    const theme = TestBed.inject(ThemeService);
    const prefs = TestBed.inject(PreferencesService);

    // Simulate user starting in Light mode on login page and toggling to Dark mode
    theme.set('Light', false);
    theme.toggle();
    expect(theme.preference()).toBe('Dark');
    expect(theme.isDark()).toBeTrue();

    // User signs in -> PreferencesService loads server settings
    currentUser.set({ id: 'u1', fullName: 'Rahul', email: 'u@test.local', role: 'User', isActive: true, createdAt: '' });
    let loadedTheme = '';
    prefs.load().subscribe((s) => (loadedTheme = s.theme));

    const getReq = httpMock.expectOne(`${environment.apiUrl}/settings`);
    const serverSettings: Settings = {
      currency: 'INR', theme: 'System', dateFormat: 'dd/MM/yyyy', locale: 'en-IN', emailNotifications: true, defaultBudgetAlertPercent: 80,
    };
    getReq.flush(serverSettings);

    // Syncs the explicit pre-login choice back to the server instead of reverting to Light/System
    const putReq = httpMock.expectOne(`${environment.apiUrl}/settings`);
    expect(putReq.request.method).toBe('PUT');
    expect(putReq.request.body.theme).toBe('Dark');
    putReq.flush({ ...serverSettings, theme: 'Dark' });

    expect(loadedTheme).toBe('Dark');
    expect(theme.preference()).toBe('Dark');
    expect(theme.isDark()).toBeTrue();
  });

  it('applies server theme on load when no explicit local override was set', () => {
    const theme = TestBed.inject(ThemeService);
    const prefs = TestBed.inject(PreferencesService);

    currentUser.set({ id: 'u1', fullName: 'Rahul', email: 'u@test.local', role: 'User', isActive: true, createdAt: '' });
    prefs.load().subscribe();

    const getReq = httpMock.expectOne(`${environment.apiUrl}/settings`);
    getReq.flush({
      currency: 'INR', theme: 'Dark', dateFormat: 'dd/MM/yyyy', locale: 'en-IN', emailNotifications: true, defaultBudgetAlertPercent: 80,
    });

    expect(theme.preference()).toBe('Dark');
    expect(theme.isDark()).toBeTrue();
  });

  it('keeps Dark mode when switching to another account whose server default is System', () => {
    const theme = TestBed.inject(ThemeService);
    const prefs = TestBed.inject(PreferencesService);

    // Account A enables Dark mode from topbar
    currentUser.set({ id: 'u1', fullName: 'User A', email: 'a@test.local', role: 'User', isActive: true, createdAt: '' });
    TestBed.flushEffects();
    theme.toggle(); // Dark
    prefs.setTheme(theme.preference());

    const putA = httpMock.expectOne(`${environment.apiUrl}/settings`);
    const base: Settings = {
      currency: 'INR', theme: 'Dark', dateFormat: 'dd/MM/yyyy', locale: 'en-IN', emailNotifications: true, defaultBudgetAlertPercent: 80,
    };
    putA.flush(base);

    // User logs out and logs in as Account B (which has theme: 'System' on server)
    currentUser.set(null);
    TestBed.flushEffects();
    currentUser.set({ id: 'u2', fullName: 'Admin B', email: 'b@test.local', role: 'Admin', isActive: true, createdAt: '' });
    TestBed.flushEffects();

    let loadedTheme = '';
    prefs.load().subscribe((s) => (loadedTheme = s.theme));
    const getB = httpMock.expectOne(`${environment.apiUrl}/settings`);
    getB.flush({ ...base, theme: 'System' });

    const syncB = httpMock.expectOne(`${environment.apiUrl}/settings`);
    expect(syncB.request.method).toBe('PUT');
    expect(syncB.request.body.theme).toBe('Dark');
    syncB.flush(base);

    expect(loadedTheme).toBe('Dark');
    expect(theme.isDark()).toBeTrue();
  });

  it('clears UserContextService selected book when user signs out or switches account', () => {
    const ctx = TestBed.inject(UserContextService);
    currentUser.set({ id: 'a1', fullName: 'Admin', email: 'a@test.local', role: 'Admin', isActive: true, createdAt: '' });
    TestBed.flushEffects();

    ctx.select({ id: 'u1', fullName: 'Rahul', email: 'u@test.local', role: 'User' });
    expect(ctx.effectiveUserId()).toBe('u1');

    currentUser.set(null);
    TestBed.flushEffects();
    expect(ctx.selected()).toBeNull();
    expect(ctx.effectiveUserId()).toBeNull();
  });
});
