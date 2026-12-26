import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { authGuard, roleGuard } from './guards';
import { AuthService } from '../services/auth.service';
import { Role } from '../models/models';

describe('route guards', () => {
  const role = signal<Role | null>(null);
  const authStub = {
    isAuthenticated: () => role() !== null,
    hasRole: (...roles: Role[]) => !!role() && roles.includes(role()!),
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: authStub }] });
  });

  const run = (guard: typeof authGuard, data: Record<string, unknown> = {}) =>
    TestBed.runInInjectionContext(() => guard({ data } as unknown as ActivatedRouteSnapshot, { url: '/budgets' } as RouterStateSnapshot));

  it('redirects anonymous users to login with returnUrl', () => {
    role.set(null);
    const result = run(authGuard) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(result)).toBe('/auth/login?returnUrl=%2Fbudgets');
  });

  it('blocks a Viewer from bookkeeping routes', () => {
    role.set('Viewer');
    const result = run(roleGuard, { roles: ['Admin', 'Accountant', 'User'] }) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(result)).toBe('/forbidden');
  });

  it('allows an Accountant into bookkeeping routes', () => {
    role.set('Accountant');
    expect(run(roleGuard, { roles: ['Admin', 'Accountant', 'User'] })).toBeTrue();
  });
});
