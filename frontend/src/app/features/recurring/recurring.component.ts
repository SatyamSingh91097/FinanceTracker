import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { forkJoin } from 'rxjs';
import { AccountsApi, CategoriesApi, RecurringApi } from '@app/core/api/finance-api';
import { Account, Category, RecurringTransaction } from '@app/core/models/models';
import { AuthService } from '@app/core/services/auth.service';
import { ConfirmService } from '@app/core/services/confirm.service';
import { ToastService } from '@app/core/services/toast.service';
import { fromIsoDate } from '@app/core/utils';
import { EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonComponent } from '@app/shared/components/states.component';
import { AppDatePipe } from '@app/shared/pipes/app-date.pipe';
import { MoneyPipe } from '@app/shared/pipes/money.pipe';
import { RecurringDialogComponent } from './recurring-dialog.component';

@Component({
  selector: 'ft-recurring',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatMenuModule, PageHeaderComponent, SkeletonComponent, EmptyStateComponent, ErrorStateComponent, MoneyPipe, AppDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ft-page">
      <ft-page-header title="Recurring transactions" subtitle="Salaries, rent, subscriptions and bills — scheduled once, tracked forever.">
        @if (auth.canWrite()) { <button mat-flat-button (click)="open()"><mat-icon>add</mat-icon>New schedule</button> }
      </ft-page-header>

      @if (failed() && !loaded()) {
        <div class="ft-card"><ft-error-state (retry)="load()" /></div>
      } @else if (loading() && !loaded()) {
        <div class="ft-card"><ft-skeleton [lines]="5" [height]="48" /></div>
      } @else if (!items().length) {
        <div class="ft-card" [class.ft-refreshing]="loading()"><ft-empty-state icon="event_repeat" title="Nothing scheduled" message="Add rent, salary or subscriptions so they're recorded automatically and you get reminders before bills are due."
          [actionText]="auth.canWrite() ? 'New schedule' : undefined" (action)="open()" /></div>
      } @else {
        <div class="ft-card list" [class.ft-refreshing]="loading()">
          @for (r of items(); track r.id) {
            <div class="item" [class.inactive]="!r.isActive">
              <span class="ft-cat-icon" [style.background]="r.categoryColor + '22'" [style.color]="r.categoryColor"><mat-icon aria-hidden="true">{{ r.categoryIcon }}</mat-icon></span>
              <div class="main">
                <strong>{{ r.description }}</strong>
                <span class="ft-muted">{{ describe(r) }} · {{ r.accountName }}</span>
              </div>
              <div class="due">
                @if (r.isActive) {
                  <span class="ft-chip" [class.ft-chip--warning]="daysUntil(r) <= r.reminderDaysBefore && r.type === 'Expense'">
                    {{ daysUntil(r) === 0 ? 'Due today' : daysUntil(r) < 0 ? 'Overdue' : 'In ' + daysUntil(r) + 'd' }}
                  </span>
                  <span class="ft-muted small">{{ r.nextRunDate | appDate }}</span>
                } @else { <span class="ft-chip">Paused</span> }
              </div>
              <span class="ft-amount amt" [class.ft-amount--income]="r.type === 'Income'" [class.ft-amount--expense]="r.type === 'Expense'">{{ r.amount | money }}</span>
              <span class="ft-chip mode" [class.ft-chip--primary]="r.autoCreate">{{ r.autoCreate ? 'Auto' : 'Reminder' }}</span>
              @if (auth.canWrite()) {
                <button mat-icon-button [matMenuTriggerFor]="m" [attr.aria-label]="'Actions for ' + r.description"><mat-icon>more_vert</mat-icon></button>
                <mat-menu #m="matMenu">
                  <button mat-menu-item (click)="open(r)"><mat-icon>edit</mat-icon>Edit</button>
                  @if (r.isActive) { <button mat-menu-item (click)="skip(r)"><mat-icon>skip_next</mat-icon>Skip next</button> }
                  <button mat-menu-item (click)="remove(r)"><mat-icon>delete</mat-icon>Delete</button>
                </mat-menu>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .list { padding: 8px 12px; }
    .item { display: flex; align-items: center; gap: 14px; padding: 14px 10px; border-radius: 12px; transition: background-color .15s var(--ft-ease), transform .2s var(--ft-ease); }
    .item:hover { background: var(--ft-surface-2); transform: translateX(4px); }
    .item.inactive { opacity: .55; }
    .main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; strong { font-size: 14.5px; } span { font-size: 12.5px; } }
    .due { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; min-width: 96px; }
    .small { font-size: 12px; }
    .amt { min-width: 110px; text-align: right; font-size: 15px; }
    @media (max-width: 767px) { .item { flex-wrap: wrap; } .mode { display: none; } .amt { min-width: 0; } }
  `,
})
export class RecurringComponent implements OnInit {
  private readonly api = inject(RecurringApi);
  private readonly accountsApi = inject(AccountsApi);
  private readonly categoriesApi = inject(CategoriesApi);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);

  readonly items = signal<RecurringTransaction[]>([]);
  readonly loading = signal(true);
  readonly loaded = signal(false);
  readonly failed = signal(false);
  private accounts: Account[] = [];
  private categories: Category[] = [];

  ngOnInit(): void {
    forkJoin([this.accountsApi.list(), this.categoriesApi.tree()]).pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([a, c]) => { this.accounts = a; this.categories = c; });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.list().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => { this.items.set(r); this.loaded.set(true); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); },
    });
  }

  describe(r: RecurringTransaction): string {
    const unit = { Daily: 'day', Weekly: 'week', Monthly: 'month', Yearly: 'year' }[r.frequency];
    return r.interval === 1 ? `Every ${unit}` : `Every ${r.interval} ${unit}s`;
  }

  daysUntil(r: RecurringTransaction): number {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return Math.round((fromIsoDate(r.nextRunDate).getTime() - today.getTime()) / 86_400_000);
  }

  open(item?: RecurringTransaction): void {
    if (!this.accounts.length) { this.toast.info('Create an account first.'); return; }
    this.dialog.open(RecurringDialogComponent, { width: '600px', maxHeight: '92vh', data: { item, accounts: this.accounts, categories: this.categories } })
      .afterClosed().subscribe((r) => r && this.load());
  }

  skip(r: RecurringTransaction): void {
    this.api.skip(r.id).subscribe(() => { this.toast.success('Next occurrence skipped'); this.load(); });
  }

  remove(r: RecurringTransaction): void {
    this.confirm.ask({ title: 'Delete schedule?', message: `"${r.description}" will stop recurring. Past transactions are kept.`, confirmText: 'Delete', danger: true })
      .subscribe((ok) => ok && this.api.delete(r.id).subscribe(() => { this.toast.success('Schedule deleted'); this.load(); }));
  }
}
