import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { debounceTime } from 'rxjs';
import { AdminApi } from '@app/core/api/admin-api';
import { AdminStats, PagedResult, Role, User } from '@app/core/models/models';
import { AuthService } from '@app/core/services/auth.service';
import { ConfirmService } from '@app/core/services/confirm.service';
import { ToastService } from '@app/core/services/toast.service';
import { EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonComponent } from '@app/shared/components/states.component';
import { AppDatePipe } from '@app/shared/pipes/app-date.pipe';
import { ROLE_INFO, UserDialogComponent } from './user-dialog.component';

@Component({
  selector: 'ft-admin-users',
  standalone: true,
  imports: [ReactiveFormsModule, MatTableModule, MatPaginatorModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule, MatMenuModule,
    PageHeaderComponent, SkeletonComponent, EmptyStateComponent, ErrorStateComponent, AppDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ft-page">
      <ft-page-header title="Users" subtitle="Create accounts, assign roles and deactivate access.">
        <button mat-stroked-button (click)="runJob()"><mat-icon>play_arrow</mat-icon>Run scheduler now</button>
        <button mat-flat-button (click)="open()"><mat-icon>person_add</mat-icon>New user</button>
      </ft-page-header>

      @if (stats(); as s) {
        <div class="ft-grid ft-grid--kpi stats">
          <div class="ft-card stat"><span class="ft-muted">Total users</span><strong>{{ s.totalUsers }}</strong></div>
          <div class="ft-card stat"><span class="ft-muted">Active</span><strong>{{ s.activeUsers }}</strong></div>
          <div class="ft-card stat"><span class="ft-muted">Transactions (30 days)</span><strong>{{ s.transactionsLast30Days }}</strong></div>
          <div class="ft-card stat"><span class="ft-muted">By role</span>
            <div class="roles">@for (r of roles; track r) { <span class="ft-chip">{{ r }} {{ s.usersByRole[r] ?? 0 }}</span> }</div></div>
        </div>
      }

      <form class="ft-toolbar" [formGroup]="filters">
        <mat-form-field class="search"><mat-label>Search name or email</mat-label><mat-icon matPrefix>search</mat-icon><input matInput formControlName="search" /></mat-form-field>
        <mat-form-field><mat-label>Role</mat-label>
          <mat-select formControlName="role"><mat-option value="">All</mat-option>@for (r of roles; track r) { <mat-option [value]="r">{{ r }}</mat-option> }</mat-select>
        </mat-form-field>
      </form>

      @if (failed()) {
        <div class="ft-card"><ft-error-state (retry)="load()" /></div>
      } @else if (loading() && !result()) {
        <div class="ft-card"><ft-skeleton [lines]="6" [height]="40" /></div>
      } @else if (!result()?.items?.length) {
        <div class="ft-card"><ft-empty-state icon="group_off" title="No users match" /></div>
      } @else {
        <div [class.ft-refreshing]="loading()">
        <div class="ft-table-wrap">
          <table mat-table [dataSource]="result()!.items">
            <ng-container matColumnDef="name"><th mat-header-cell *matHeaderCellDef>User</th>
              <td mat-cell *matCellDef="let u"><div class="u"><strong>{{ u.fullName }}</strong><span class="ft-muted">{{ u.email }}</span></div></td></ng-container>
            <ng-container matColumnDef="role"><th mat-header-cell *matHeaderCellDef>Role</th>
              <td mat-cell *matCellDef="let u"><span class="ft-chip" [class.ft-chip--primary]="u.role === 'Admin'">{{ u.role }}</span></td></ng-container>
            <ng-container matColumnDef="status"><th mat-header-cell *matHeaderCellDef>Status</th>
              <td mat-cell *matCellDef="let u"><span class="ft-chip" [class.ft-chip--success]="u.isActive" [class.ft-chip--danger]="!u.isActive">{{ u.isActive ? 'Active' : 'Inactive' }}</span></td></ng-container>
            <ng-container matColumnDef="lastLogin"><th mat-header-cell *matHeaderCellDef>Last sign-in</th>
              <td mat-cell *matCellDef="let u" class="ft-muted">{{ u.lastLoginAt ? (u.lastLoginAt | appDate: true) : 'Never' }}</td></ng-container>
            <ng-container matColumnDef="actions"><th mat-header-cell *matHeaderCellDef><span class="cdk-visually-hidden">Actions</span></th>
              <td mat-cell *matCellDef="let u" class="r">
                <button mat-icon-button [matMenuTriggerFor]="m" [attr.aria-label]="'Actions for ' + u.fullName"><mat-icon>more_vert</mat-icon></button>
                <mat-menu #m="matMenu">
                  <button mat-menu-item (click)="open(u)"><mat-icon>edit</mat-icon>Edit</button>
                  <button mat-menu-item [matMenuTriggerFor]="roleMenu" [disabled]="u.id === auth.user()?.id"><mat-icon>badge</mat-icon>Change role</button>
                  <mat-menu #roleMenu="matMenu">
                    @for (r of roles; track r) { <button mat-menu-item (click)="changeRole(u, r)" [disabled]="u.role === r">{{ r }}</button> }
                  </mat-menu>
                  <button mat-menu-item (click)="remove(u)" [disabled]="u.id === auth.user()?.id"><mat-icon>person_remove</mat-icon>Delete</button>
                </mat-menu>
              </td></ng-container>
            <tr mat-header-row *matHeaderRowDef="cols"></tr>
            <tr mat-row *matRowDef="let row; columns: cols"></tr>
          </table>
        </div>
        <mat-paginator [length]="result()!.totalCount" [pageIndex]="page - 1" [pageSize]="20" [hidePageSize]="true" (page)="onPage($event)" />
        </div>
      }
    </div>
  `,
  styles: `
    .stats { margin-bottom: 16px; }
    .stat { display: flex; flex-direction: column; gap: 6px; strong { font-size: 24px; } }
    .roles { display: flex; flex-wrap: wrap; gap: 4px; }
    .search { flex: 1 1 280px; }
    .u { display: flex; flex-direction: column; padding: 6px 0; span { font-size: 13px; } }
    .r { text-align: right; }
    mat-paginator { background: transparent; }
  `,
})
export class AdminUsersComponent implements OnInit {
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);

  readonly roles = Object.keys(ROLE_INFO) as Role[];
  readonly cols = ['name', 'role', 'status', 'lastLogin', 'actions'];
  readonly result = signal<PagedResult<User> | null>(null);
  readonly stats = signal<AdminStats | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  page = 1;

  readonly filters = inject(NonNullableFormBuilder).group({ search: [''], role: ['' as Role | ''] });

  ngOnInit(): void {
    this.filters.valueChanges.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => { this.page = 1; this.load(); });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    const f = this.filters.getRawValue();
    this.api.users({ page: this.page, pageSize: 20, search: f.search || null, role: f.role || null }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => { this.result.set(r); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); },
    });
    this.api.stats().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((s) => this.stats.set(s));
  }

  onPage(e: PageEvent): void { this.page = e.pageIndex + 1; this.load(); }

  open(user?: User): void {
    this.dialog.open(UserDialogComponent, { width: '520px', data: user }).afterClosed().subscribe((r) => r && this.load());
  }

  changeRole(u: User, role: Role): void {
    this.confirm.ask({ title: `Make ${u.fullName} ${role === 'Admin' ? 'an' : 'a'} ${role}?`, message: `${ROLE_INFO[role]}. They'll be signed out so the new role takes effect.`, confirmText: 'Change role' })
      .subscribe((ok) => ok && this.api.changeRole(u.id, role).subscribe(() => { this.toast.success('Role updated'); this.load(); }));
  }

  remove(u: User): void {
    this.confirm.ask({ title: `Delete ${u.fullName}?`, message: 'They lose access immediately. Their financial records are kept for audit.', confirmText: 'Delete', danger: true })
      .subscribe((ok) => ok && this.api.deleteUser(u.id).subscribe(() => { this.toast.success('User deleted'); this.load(); }));
  }

  runJob(): void {
    this.api.runRecurringJob().subscribe((r) => this.toast.success(`Scheduler ran: ${r.transactionsCreated} transactions, ${r.remindersSent} reminders`));
  }
}
