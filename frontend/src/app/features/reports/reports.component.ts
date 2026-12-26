import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTabsModule } from '@angular/material/tabs';
import { ChartConfiguration } from 'chart.js';
import { BaseChartDirective } from 'ng2-charts';
import { AccountsApi, ReportsApi } from '@app/core/api/finance-api';
import { Account, Report } from '@app/core/models/models';
import { ThemeService } from '@app/core/services/theme.service';
import { saveBlob, startOfMonth, endOfMonth, toIsoDate } from '@app/core/utils';
import { EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonComponent } from '@app/shared/components/states.component';
import { AppDatePipe } from '@app/shared/pipes/app-date.pipe';
import { MoneyPipe } from '@app/shared/pipes/money.pipe';

type Preset = 'thisMonth' | 'lastMonth' | 'quarter' | 'ytd' | 'lastYear';

@Component({
  selector: 'ft-reports',
  standalone: true,
  imports: [
    ReactiveFormsModule, BaseChartDirective, MatButtonModule, MatChipsModule, MatDatepickerModule, MatFormFieldModule, MatInputModule,
    MatSelectModule, MatIconModule, MatTabsModule, MatProgressSpinnerModule, PageHeaderComponent, SkeletonComponent, EmptyStateComponent,
    ErrorStateComponent, MoneyPipe, AppDatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ft-page">
      <ft-page-header title="Reports & analytics" subtitle="Slice your finances by date, category and account. Export to PDF or Excel.">
        <button mat-stroked-button (click)="export('xlsx')" [disabled]="!report() || exporting()"><mat-icon>table_view</mat-icon>Excel</button>
        <button mat-flat-button (click)="export('pdf')" [disabled]="!report() || exporting()">
          @if (exporting()) { <mat-spinner diameter="16" /> } @else { <mat-icon>picture_as_pdf</mat-icon> } PDF
        </button>
      </ft-page-header>

      <form class="ft-card filters" [formGroup]="form" (ngSubmit)="load()">
        <mat-chip-listbox aria-label="Quick ranges" [value]="preset()" (change)="applyPreset($event.value)">
          <mat-chip-option value="thisMonth">This month</mat-chip-option>
          <mat-chip-option value="lastMonth">Last month</mat-chip-option>
          <mat-chip-option value="quarter">Last 3 months</mat-chip-option>
          <mat-chip-option value="ytd">Year to date</mat-chip-option>
          <mat-chip-option value="lastYear">Last year</mat-chip-option>
        </mat-chip-listbox>
        <div class="row">
          <mat-form-field>
            <mat-label>Date range</mat-label>
            <mat-date-range-input [rangePicker]="rp">
              <input matStartDate formControlName="from" />
              <input matEndDate formControlName="to" />
            </mat-date-range-input>
            <mat-datepicker-toggle matIconSuffix [for]="rp" />
            <mat-date-range-picker #rp />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Account</mat-label>
            <mat-select formControlName="accountId">
              <mat-option value="">All accounts</mat-option>
              @for (a of accounts(); track a.id) { <mat-option [value]="a.id">{{ a.name }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <button mat-flat-button type="submit"><mat-icon>refresh</mat-icon>Run report</button>
        </div>
      </form>

      @if (failed() && !report()) {
        <div class="ft-card"><ft-error-state (retry)="load()" /></div>
      } @else if (loading() && !report()) {
        <div class="ft-grid ft-grid--kpi">@for (i of [1,2,3,4]; track i) { <div class="ft-card"><ft-skeleton [lines]="2" [height]="20" /></div> }</div>
        <div class="ft-card section"><ft-skeleton [height]="280" /></div>
      } @else {
        @if (report(); as r) {
        <div [class.ft-refreshing]="loading()">
        @if (r.transactionCount === 0) {
          <div class="ft-card"><ft-empty-state icon="query_stats" title="No transactions in this range" message="Try a wider date range." /></div>
        } @else {
          <div class="ft-grid ft-grid--kpi">
            <div class="ft-card stat"><span class="ft-muted">Income</span><strong class="ft-amount--income">{{ r.totalIncome | money: r.currency }}</strong></div>
            <div class="ft-card stat"><span class="ft-muted">Expenses</span><strong class="ft-amount--expense">{{ r.totalExpense | money: r.currency }}</strong></div>
            <div class="ft-card stat"><span class="ft-muted">Net</span><strong>{{ r.net | money: r.currency }}</strong></div>
            <div class="ft-card stat"><span class="ft-muted">Savings rate · {{ r.transactionCount }} txns</span><strong>{{ r.savingsRate }}%</strong></div>
          </div>

          <div class="ft-card section">
            <mat-tab-group animationDuration="0ms">
              <mat-tab label="By category">
                <div class="tab">
                  <div class="chart"><canvas baseChart [type]="'bar'" [data]="categoryChart().data" [options]="categoryChart().options" role="img" aria-label="Expenses by category"></canvas></div>
                  <div class="ft-table-wrap"><table class="simple">
                    <thead><tr><th>Category</th><th>Type</th><th class="r">Count</th><th class="r">Amount</th><th class="r">Share</th></tr></thead>
                    <tbody>
                      @for (c of r.byCategory; track c.category + c.type + c.parentCategory) {
                        <tr><td>{{ c.parentCategory ? c.parentCategory + ' › ' : '' }}{{ c.category }}</td>
                          <td><span class="ft-chip" [class.ft-chip--success]="c.type === 'Income'" [class.ft-chip--danger]="c.type === 'Expense'">{{ c.type }}</span></td>
                          <td class="r">{{ c.count }}</td><td class="r ft-amount">{{ c.amount | money: r.currency }}</td><td class="r">{{ c.percent }}%</td></tr>
                      }
                    </tbody>
                  </table></div>
                </div>
              </mat-tab>
              <mat-tab label="By month">
                <div class="tab">
                  <div class="chart"><canvas baseChart [type]="'bar'" [data]="monthChart().data" [options]="monthChart().options" role="img" aria-label="Income and expense by month"></canvas></div>
                  <div class="ft-table-wrap"><table class="simple">
                    <thead><tr><th>Month</th><th class="r">Income</th><th class="r">Expense</th><th class="r">Net</th></tr></thead>
                    <tbody>@for (m of r.byMonth; track m.month) {
                      <tr><td>{{ m.month }}</td><td class="r">{{ m.income | money: r.currency }}</td><td class="r">{{ m.expense | money: r.currency }}</td>
                        <td class="r ft-amount" [class.ft-amount--expense]="m.net < 0" [class.ft-amount--income]="m.net >= 0">{{ m.net | money: r.currency }}</td></tr>
                    }</tbody>
                  </table></div>
                </div>
              </mat-tab>
              <mat-tab label="By account">
                <div class="tab"><div class="ft-table-wrap"><table class="simple">
                  <thead><tr><th>Account</th><th class="r">Income</th><th class="r">Expense</th><th class="r">Net</th></tr></thead>
                  <tbody>@for (a of r.byAccount; track a.account) {
                    <tr><td>{{ a.account }}</td><td class="r">{{ a.income | money: r.currency }}</td><td class="r">{{ a.expense | money: r.currency }}</td><td class="r ft-amount">{{ a.net | money: r.currency }}</td></tr>
                  }</tbody>
                </table></div></div>
              </mat-tab>
              <mat-tab label="Top expenses">
                <div class="tab"><div class="ft-table-wrap"><table class="simple">
                  <thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Account</th><th class="r">Amount</th></tr></thead>
                  <tbody>@for (e of r.topExpenses; track $index) {
                    <tr><td>{{ e.date | appDate }}</td><td>{{ e.description }}</td><td>{{ e.category }}</td><td>{{ e.account }}</td><td class="r ft-amount ft-amount--expense">{{ e.amount | money: r.currency }}</td></tr>
                  }</tbody>
                </table></div></div>
              </mat-tab>
            </mat-tab-group>
          </div>
        }
        </div>
        }
      }
    </div>
  `,
  styles: `
    .filters { margin-bottom: 16px; display: grid; gap: 12px; }
    .row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; mat-form-field { flex: 1 1 220px; } }
    .stat { display: flex; flex-direction: column; gap: 4px; strong { font-size: 22px; font-variant-numeric: tabular-nums; } }
    .section { margin-top: 16px; }
    .tab { padding-top: 16px; display: grid; gap: 16px; }
    .chart { position: relative; height: 280px; }
    table.simple { width: 100%; border-collapse: collapse; font-size: 14px; min-width: 520px; }
    .simple th { text-align: left; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--ft-text-muted); padding: 10px 14px; border-bottom: 1px solid var(--ft-border); }
    .simple td { padding: 10px 14px; border-bottom: 1px solid var(--ft-border); }
    .simple tr:last-child td { border-bottom: 0; }
    .r { text-align: right; }
    mat-spinner { display: inline-block; margin-right: 6px; }
  `,
})
export class ReportsComponent implements OnInit {
  private readonly api = inject(ReportsApi);
  private readonly accountsApi = inject(AccountsApi);
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly money = new MoneyPipe();

  readonly report = signal<Report | null>(null);
  readonly accounts = signal<Account[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly exporting = signal(false);
  readonly preset = signal<Preset | null>('thisMonth');

  readonly form = inject(NonNullableFormBuilder).group({
    from: [startOfMonth()],
    to: [endOfMonth()],
    accountId: [''],
  });

  private readonly colors = computed(() => ({
    text: this.theme.isDark() ? '#9aa4b8' : '#556070',
    grid: this.theme.isDark() ? 'rgba(255,255,255,.06)' : 'rgba(15,23,42,.06)',
    income: this.theme.isDark() ? '#45c99a' : '#12805c',
    expense: this.theme.isDark() ? '#ff7a84' : '#c62f3a',
  }));

  readonly categoryChart = computed<ChartConfiguration<'bar'>>(() => {
    const rows = (this.report()?.byCategory ?? []).filter((c) => c.type === 'Expense').slice(0, 12);
    return {
      type: 'bar',
      data: { labels: rows.map((r) => r.category), datasets: [{ label: 'Expense', data: rows.map((r) => r.amount), backgroundColor: this.colors().expense, borderRadius: 6, maxBarThickness: 22 }] },
      options: { ...this.options(), indexAxis: 'y', plugins: { legend: { display: false } } } as ChartConfiguration<'bar'>['options'],
    };
  });

  readonly monthChart = computed<ChartConfiguration<'bar'>>(() => {
    const rows = this.report()?.byMonth ?? [];
    const c = this.colors();
    return {
      type: 'bar',
      data: {
        labels: rows.map((r) => r.month),
        datasets: [
          { label: 'Income', data: rows.map((r) => r.income), backgroundColor: c.income, borderRadius: 6, maxBarThickness: 26 },
          { label: 'Expense', data: rows.map((r) => r.expense), backgroundColor: c.expense, borderRadius: 6, maxBarThickness: 26 },
        ],
      },
      options: this.options(),
    };
  });

  ngOnInit(): void {
    this.accountsApi.list(true).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((a) => this.accounts.set(a));
    this.load();
  }

  applyPreset(p: Preset | null): void {
    if (!p) return;
    this.preset.set(p);
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const ranges: Record<Preset, [Date, Date]> = {
      thisMonth: [startOfMonth(now), endOfMonth(now)],
      lastMonth: [new Date(y, m - 1, 1), new Date(y, m, 0)],
      quarter: [new Date(y, m - 2, 1), endOfMonth(now)],
      ytd: [new Date(y, 0, 1), now],
      lastYear: [new Date(y - 1, 0, 1), new Date(y - 1, 11, 31)],
    };
    const [from, to] = ranges[p];
    this.form.patchValue({ from, to });
    this.load();
  }

  load(): void {
    const { from, to, accountId } = this.form.getRawValue();
    if (!from || !to) return;
    this.loading.set(true);
    this.failed.set(false);
    this.api.summary(toIsoDate(from), toIsoDate(to), accountId || null).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => { this.report.set(r); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); },
    });
  }

  export(format: 'pdf' | 'xlsx'): void {
    const { from, to, accountId } = this.form.getRawValue();
    this.exporting.set(true);
    this.api.export(toIsoDate(from), toIsoDate(to), format, accountId || null).subscribe({
      next: (b) => { saveBlob(b, `finance-report-${toIsoDate(from)}-${toIsoDate(to)}.${format}`); this.exporting.set(false); },
      error: () => this.exporting.set(false),
    });
  }

  private options(): ChartConfiguration<'bar'>['options'] {
    const c = this.colors();
    const cur = this.report()?.currency;
    return {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: 'bottom', labels: { color: c.text, usePointStyle: true, boxWidth: 8 } } },
      scales: {
        x: { grid: { color: c.grid }, ticks: { color: c.text } },
        y: { grid: { color: c.grid }, ticks: { color: c.text, callback: (v) => (typeof v === 'number' ? this.money.transform(v, cur, true) : v) } },
      },
    };
  }
}
