import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatTooltipModule } from '@angular/material/tooltip';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, interval, map, startWith, switchMap, catchError, of } from 'rxjs';
import { AdminApi } from '@app/core/api/admin-api';
import { NotificationsApi } from '@app/core/api/finance-api';
import { Role, UserLookup } from '@app/core/models/models';
import { AuthService } from '@app/core/services/auth.service';
import { PreferencesService } from '@app/core/services/preferences.service';
import { ThemeService } from '@app/core/services/theme.service';
import { UserContextService } from '@app/core/services/user-context.service';

interface NavItem { label: string; icon: string; path: string; roles?: Role[]; }

const NAV: { section: string; items: NavItem[] }[] = [
  { section: 'Overview', items: [
    { label: 'Dashboard', icon: 'space_dashboard', path: '/dashboard' },
    { label: 'Transactions', icon: 'receipt_long', path: '/transactions', roles: ['Admin', 'Accountant', 'User'] },
    { label: 'Accounts', icon: 'account_balance_wallet', path: '/accounts', roles: ['Admin', 'Accountant', 'User'] },
  ] },
  { section: 'Planning', items: [
    { label: 'Budgets', icon: 'donut_large', path: '/budgets', roles: ['Admin', 'Accountant', 'User'] },
    { label: 'Recurring', icon: 'event_repeat', path: '/recurring', roles: ['Admin', 'Accountant', 'User'] },
    { label: 'Categories', icon: 'category', path: '/categories', roles: ['Admin', 'Accountant', 'User'] },
    { label: 'Reports', icon: 'bar_chart', path: '/reports', roles: ['Admin', 'Accountant', 'User'] },
  ] },
  { section: 'Admin', items: [
    { label: 'Users', icon: 'group', path: '/admin/users', roles: ['Admin'] },
    { label: 'Audit logs', icon: 'history', path: '/admin/audit-logs', roles: ['Admin'] },
  ] },
];

@Component({
  selector: 'ft-shell',
  standalone: true,
  imports: [
    RouterOutlet, RouterLink, RouterLinkActive, FormsModule, MatSidenavModule, MatIconModule, MatButtonModule,
    MatMenuModule, MatBadgeModule, MatTooltipModule, MatDividerModule, MatSelectModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  readonly ctx = inject(UserContextService);
  private readonly prefs = inject(PreferencesService);
  private readonly notificationsApi = inject(NotificationsApi);
  private readonly adminApi = inject(AdminApi);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly isMobile = toSignal(inject(BreakpointObserver).observe('(max-width: 959px)').pipe(map((r) => r.matches)), { initialValue: false });
  readonly sidenavOpen = signal(true);
  readonly unread = this.notificationsApi.unread;
  readonly users = signal<UserLookup[]>([]);

  readonly nav = computed(() =>
    NAV.map((s) => ({ ...s, items: s.items.filter((i) => !i.roles || this.auth.hasRole(...i.roles)) })).filter((s) => s.items.length > 0),
  );
  readonly initials = computed(() =>
    (this.auth.user()?.fullName ?? '?').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase(),
  );

  ngOnInit(): void {
    this.prefs.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ error: () => void 0 });

    // Poll the unread badge every 60s. Cheap endpoint; swap for SignalR if real-time is needed.
    interval(60_000).pipe(
      startWith(0),
      switchMap(() => this.notificationsApi.unreadCount().pipe(catchError(() => of({ count: 0 })))),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();

    if (this.auth.canSeeAllData()) {
      this.adminApi.lookup().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((u) => {
        this.users.set(u);
        this.ctx.select(u.find((x) => x.id === this.auth.user()?.id) ?? null);
      });
    }

    // Close the drawer after navigating on mobile.
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.isMobile()) this.sidenavOpen.set(false);
    });
  }

  onSelectUser(id: string): void {
    this.ctx.select(this.users().find((u) => u.id === id) ?? null);
    // Reload the current page so it fetches the newly selected user's data.
    const url = this.router.url;
    this.router.navigateByUrl('/', { skipLocationChange: true }).then(() => this.router.navigateByUrl(url));
  }

  toggleTheme(): void {
    this.theme.toggle();
    this.prefs.setTheme(this.theme.preference());
  }

  refreshUnread(): void {
    this.notificationsApi.unreadCount().subscribe();
  }

  logout(): void {
    this.auth.logout();
  }
}
