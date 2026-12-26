import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { BudgetsApi, CategoriesApi } from '@app/core/api/finance-api';
import { Budget, Category } from '@app/core/models/models';
import { AuthService } from '@app/core/services/auth.service';
import { ConfirmService } from '@app/core/services/confirm.service';
import { PreferencesService } from '@app/core/services/preferences.service';
import { ToastService } from '@app/core/services/toast.service';
import { MONTHS } from '@app/core/utils';
import { EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonComponent } from '@app/shared/components/states.component';
import { Tilt3dDirective } from '@app/shared/directives/tilt-3d.directive';
import { MoneyPipe } from '@app/shared/pipes/money.pipe';
import { BudgetDialogComponent } from './budget-dialog.component';

@Component({
  selector: 'ft-budgets',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatProgressBarModule, PageHeaderComponent, SkeletonComponent, EmptyStateComponent, ErrorStateComponent, MoneyPipe, Tilt3dDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ft-page">
      <ft-page-header title="Budgets" subtitle="Monthly and yearly limits per category, with alerts before you overspend.">
        <div class="month-nav" role="group" aria-label="Choose month">
          <button mat-icon-button (click)="shift(-1)" aria-label="Previous month"><mat-icon>chevron_left</mat-icon></button>
          <span class="month-label" aria-live="polite">{{ months[month() - 1] }} {{ year() }}</span>
          <button mat-icon-button (click)="shift(1)" aria-label="Next month"><mat-icon>chevron_right</mat-icon></button>
        </div>
        @if (auth.canWrite()) { <button mat-flat-button (click)="open()"><mat-icon>add</mat-icon>New budget</button> }
      </ft-page-header>

      @if (failed() && !loaded()) {
        <div class="ft-card"><ft-error-state (retry)="load()" /></div>
      } @else if (loading() && !loaded()) {
        <div class="ft-grid ft-grid--3">@for (i of [1,2,3]; track i) { <div class="ft-card"><ft-skeleton [lines]="4" /></div> }</div>
      } @else if (!budgets().length) {
        <div class="ft-card" [class.ft-refreshing]="loading()"><ft-empty-state icon="donut_large" title="No budgets for this month"
          message="Pick a category and a limit. We'll notify you in-app and by email as you approach it."
          [actionText]="auth.canWrite() ? 'Create budget' : undefined" (action)="open()" /></div>
      } @else {
        <div [class.ft-refreshing]="loading()">
        <div class="ft-grid ft-grid--kpi summary">
          <div class="ft-card"><span class="ft-muted">Total budgeted</span><strong>{{ totals().budget | money }}</strong></div>
          <div class="ft-card"><span class="ft-muted">Spent so far</span><strong>{{ totals().spent | money }}</strong></div>
          <div class="ft-card"><span class="ft-muted">Over budget</span><strong [class.bad]="totals().over > 0">{{ totals().over }} {{ totals().over === 1 ? 'category' : 'categories' }}</strong></div>
        </div>
        <div class="ft-grid ft-grid--3 ft-stagger">
          @for (b of budgets(); track b.id) {
            <article class="ft-card ft-card--hover budget" ftTilt3d [maxTilt]="5" [liftScale]="1.012">
              <div class="head">
                <span class="ft-cat-icon ft-3d-pop" [style.background]="b.categoryColor + '22'" [style.color]="b.categoryColor"><mat-icon aria-hidden="true">{{ b.categoryIcon }}</mat-icon></span>
                <div class="title"><strong>{{ b.categoryName }}</strong><span class="ft-muted">{{ b.period === 'Yearly' ? 'Yearly · ' + b.year : 'Monthly' }}</span></div>
                <span class="ft-chip" [class.ft-chip--success]="b.status === 'ok'" [class.ft-chip--warning]="b.status === 'warning'" [class.ft-chip--danger]="b.status === 'exceeded'">
                  {{ b.status === 'ok' ? 'On track' : b.status === 'warning' ? 'Close to limit' : 'Exceeded' }}
                </span>
                @if (auth.canWrite()) {
                  <button mat-icon-button [matMenuTriggerFor]="m" [attr.aria-label]="'Actions for ' + b.categoryName + ' budget'"><mat-icon>more_vert</mat-icon></button>
                  <mat-menu #m="matMenu">
                    <button mat-menu-item (click)="open(b)"><mat-icon>edit</mat-icon>Edit</button>
                    <button mat-menu-item (click)="remove(b)"><mat-icon>delete</mat-icon>Delete</button>
                  </mat-menu>
                }
              </div>
              <div class="amounts"><span class="ft-amount">{{ b.spent | money }}</span><span class="ft-muted">of {{ b.amount | money }}</span></div>
              <div class="bar" role="progressbar" [attr.aria-valuenow]="b.percentUsed" aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="b.categoryName + ' budget used'">
                <div [style.width.%]="b.percentUsed > 100 ? 100 : b.percentUsed" [attr.data-status]="b.status"></div>
                <span class="marker" [style.left.%]="b.alertThresholdPercent" aria-hidden="true"></span>
              </div>
              <div class="foot ft-muted">
                <span>{{ b.percentUsed }}% used</span>
                <span [class.bad]="b.remaining < 0">{{ b.remaining < 0 ? (-b.remaining | money) + ' over' : (b.remaining | money) + ' left' }}</span>
              </div>
            </article>
          }
        </div>
        </div>
      }
    </div>
  `,
  styles: `
    .month-nav { display: flex; align-items: center; gap: 4px; background: var(--ft-surface); border: 1px solid var(--ft-border-strong); border-radius: 12px; padding: 2px 4px; box-shadow: var(--ft-shadow-sm); }
    .month-label { min-width: 130px; text-align: center; font-family: 'Plus Jakarta Sans', Inter, sans-serif; font-weight: 700; font-size: 14px; }
    .summary { margin-bottom: 20px; .ft-card { display: flex; flex-direction: column; gap: 6px; } strong { font-family: 'Plus Jakarta Sans', Inter, sans-serif; font-size: 24px; font-weight: 800; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; } }
    .budget { display: flex; flex-direction: column; gap: 14px; }
    .head { display: flex; align-items: center; gap: 10px; }
    .title { flex: 1; display: flex; flex-direction: column; min-width: 0; strong { font-size: 15px; } span { font-size: 12px; } }
    .amounts { display: flex; align-items: baseline; gap: 6px; .ft-amount { font-family: 'Plus Jakarta Sans', Inter, sans-serif; font-size: 24px; font-weight: 800; } }
    .bar { position: relative; height: 10px; border-radius: 999px; background: var(--ft-surface-2); }
    .bar > div { height: 100%; border-radius: 999px; background: var(--ft-success); transition: width .6s var(--ft-ease); }
    .bar > div[data-status='warning'] { background: var(--ft-warning); }
    .bar > div[data-status='exceeded'] { background: var(--ft-danger); }
    .marker { position: absolute; top: -3px; width: 2px; height: 16px; border-radius: 2px; background: var(--ft-text); opacity: .35; }
    .foot { display: flex; justify-content: space-between; font-size: 12.5px; font-weight: 500; }
    .bad { color: var(--ft-danger); font-weight: 600; }
  `,
})
export class BudgetsComponent implements OnInit {
  private readonly api = inject(BudgetsApi);
  private readonly categoriesApi = inject(CategoriesApi);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly prefs = inject(PreferencesService);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);
  readonly months = MONTHS;

  readonly year = signal(new Date().getFullYear());
  readonly month = signal(new Date().getMonth() + 1);
  readonly budgets = signal<Budget[]>([]);
  readonly loading = signal(true);
  readonly loaded = signal(false);
  readonly failed = signal(false);
  private categories: Category[] = [];

  readonly totals = computed(() => {
    const monthly = this.budgets().filter((b) => b.period === 'Monthly');
    return {
      budget: monthly.reduce((s, b) => s + b.amount, 0),
      spent: monthly.reduce((s, b) => s + b.spent, 0),
      over: this.budgets().filter((b) => b.status === 'exceeded').length,
    };
  });

  ngOnInit(): void {
    this.categoriesApi.tree('Expense').pipe(takeUntilDestroyed(this.destroyRef)).subscribe((c) => (this.categories = c));
    this.load();
  }

  shift(delta: number): void {
    const d = new Date(this.year(), this.month() - 1 + delta, 1);
    this.year.set(d.getFullYear());
    this.month.set(d.getMonth() + 1);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.list(this.year(), this.month()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (b) => { this.budgets.set(b); this.loaded.set(true); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); },
    });
  }

  open(budget?: Budget): void {
    this.dialog.open(BudgetDialogComponent, {
      width: '520px',
      data: { budget, categories: this.categories, year: this.year(), month: this.month(), defaultAlert: this.prefs.settings().defaultBudgetAlertPercent },
    }).afterClosed().subscribe((r) => r && this.load());
  }

  remove(b: Budget): void {
    this.confirm.ask({ title: 'Delete budget?', message: `The ${b.categoryName} budget will be removed.`, confirmText: 'Delete', danger: true })
      .subscribe((ok) => ok && this.api.delete(b.id).subscribe(() => { this.toast.success('Budget deleted'); this.load(); }));
  }
}
