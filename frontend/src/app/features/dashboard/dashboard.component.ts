import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { RouterLink } from '@angular/router';
import { ChartConfiguration } from 'chart.js';
import { BaseChartDirective } from 'ng2-charts';
import { DashboardApi } from '@app/core/api/finance-api';
import { Dashboard, Share } from '@app/core/models/models';
import { AuthService } from '@app/core/services/auth.service';
import { ThemeService } from '@app/core/services/theme.service';
import { endOfMonth, startOfMonth, toIsoDate } from '@app/core/utils';
import { KpiCardComponent } from '@app/shared/components/kpi-card.component';
import { EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonComponent } from '@app/shared/components/states.component';
import { AppDatePipe } from '@app/shared/pipes/app-date.pipe';
import { MoneyPipe } from '@app/shared/pipes/money.pipe';

type RangeKey = 'month' | 'last3' | 'year';

@Component({
  selector: 'ft-dashboard',
  standalone: true,
  imports: [
    RouterLink, BaseChartDirective, MatButtonModule, MatButtonToggleModule, MatIconModule, MatSelectModule, MatFormFieldModule,
    KpiCardComponent, PageHeaderComponent, SkeletonComponent, EmptyStateComponent, ErrorStateComponent, MoneyPipe, AppDatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  private readonly api = inject(DashboardApi);
  private readonly theme = inject(ThemeService);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);
  // Created inside the component's injection context, so the pipe's inject() calls resolve.
  private readonly money = new MoneyPipe();

  readonly data = signal<Dashboard | null>(null);
  readonly loading = signal(true);
  readonly failed = signal<string | null>(null);
  readonly range = signal<RangeKey>('month');
  readonly shared = signal<Share[]>([]);
  readonly ownerId = signal<string | null>(null);

  readonly greeting = computed(() => {
    const h = new Date().getHours();
    const name = this.auth.user()?.fullName.split(' ')[0] ?? '';
    return `${h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, ${name}`;
  });

  readonly isEmpty = computed(() => {
    const d = this.data();
    return !!d && d.kpis.totalIncome === 0 && d.kpis.totalExpense === 0 && d.recentTransactions.length === 0;
  });

  private readonly palette = computed(() => ({
    text: this.theme.isDark() ? '#94a3b8' : '#5b667a',
    grid: this.theme.isDark() ? 'rgba(255,255,255,.06)' : 'rgba(15,23,42,.06)',
    income: this.theme.isDark() ? '#34d399' : '#059669',
    expense: this.theme.isDark() ? '#fb7185' : '#e11d48',
    primary: this.theme.isDark() ? '#818cf8' : '#4f46e5',
    tooltipBg: this.theme.isDark() ? '#1e293b' : '#0f172a',
  }));

  readonly trendChart = computed<ChartConfiguration<'line'>>(() => {
    const d = this.data();
    const p = this.palette();
    return {
      type: 'line',
      data: {
        labels: d?.monthlyTrend.map((m) => m.label) ?? [],
        datasets: [
          {
            label: 'Income',
            data: d?.monthlyTrend.map((m) => m.income) ?? [],
            borderColor: p.income,
            backgroundColor: p.income + '1e',
            borderWidth: 2.5,
            fill: true,
            tension: 0.38,
            pointRadius: 2.5,
            pointHoverRadius: 6,
            pointBackgroundColor: p.income,
          },
          {
            label: 'Expenses',
            data: d?.monthlyTrend.map((m) => m.expense) ?? [],
            borderColor: p.expense,
            backgroundColor: p.expense + '16',
            borderWidth: 2.5,
            fill: true,
            tension: 0.38,
            pointRadius: 2.5,
            pointHoverRadius: 6,
            pointBackgroundColor: p.expense,
          },
        ],
      },
      options: this.baseOptions(true),
    };
  });

  readonly categoryChart = computed<ChartConfiguration<'doughnut'>>(() => {
    const d = this.data();
    const p = this.palette();
    return {
      type: 'doughnut',
      data: {
        labels: d?.categoryBreakdown.map((c) => c.name) ?? [],
        datasets: [{ data: d?.categoryBreakdown.map((c) => c.amount) ?? [], backgroundColor: d?.categoryBreakdown.map((c) => c.color) ?? [], borderWidth: 2, borderColor: this.theme.isDark() ? '#0f1624' : '#ffffff', hoverOffset: 8 }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '72%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: p.tooltipBg,
            padding: 10,
            cornerRadius: 10,
            callbacks: { label: (ctx) => ` ${ctx.label}: ${this.fmt(ctx.parsed as number)}` },
          },
        },
      },
    };
  });

  readonly budgetChart = computed<ChartConfiguration<'bar'>>(() => {
    const d = this.data();
    const p = this.palette();
    return {
      type: 'bar',
      data: {
        labels: d?.budgetVsActual.map((b) => b.category) ?? [],
        datasets: [
          { label: 'Budget', data: d?.budgetVsActual.map((b) => b.budget) ?? [], backgroundColor: p.primary + '38', borderRadius: 8, maxBarThickness: 26 },
          { label: 'Actual', data: d?.budgetVsActual.map((b) => b.actual) ?? [], backgroundColor: d?.budgetVsActual.map((b) => (b.actual > b.budget ? p.expense : p.primary)) ?? [], borderRadius: 8, maxBarThickness: 26 },
        ],
      },
      options: this.baseOptions(true) as ChartConfiguration<'bar'>['options'],
    };
  });

  ngOnInit(): void {
    if (this.auth.hasRole('Viewer')) {
      this.api.sharedWithMe().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (s) => {
          this.shared.set(s);
          if (s.length) { this.ownerId.set(s[0].userId); this.load(); } else { this.loading.set(false); }
        },
        error: () => { this.loading.set(false); this.failed.set('Could not load shared dashboards.'); },
      });
    } else {
      this.load();
    }
  }

  setRange(r: RangeKey): void {
    this.range.set(r);
    this.load();
  }

  setOwner(id: string): void {
    this.ownerId.set(id);
    this.load();
  }

  load(): void {
    const now = new Date();
    const to = endOfMonth(now);
    const from = this.range() === 'month' ? startOfMonth(now)
      : this.range() === 'last3' ? new Date(now.getFullYear(), now.getMonth() - 2, 1)
      : new Date(now.getFullYear(), 0, 1);

    this.loading.set(true);
    this.failed.set(null);
    this.api.get(toIsoDate(from), toIsoDate(to), this.ownerId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => { this.data.set(d); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set('We could not load your dashboard.'); },
    });
  }

  private fmt(v: number): string {
    return this.money.transform(v, this.data()?.currency);
  }

  private baseOptions(legend: boolean): ChartConfiguration<'line'>['options'] {
    const p = this.palette();
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: legend, position: 'bottom', labels: { color: p.text, usePointStyle: true, pointStyle: 'circle', boxWidth: 7, padding: 16, font: { size: 12, weight: 500 } } },
        tooltip: {
          backgroundColor: p.tooltipBg,
          padding: 12,
          cornerRadius: 10,
          titleFont: { size: 12.5, weight: 600 },
          bodyFont: { size: 12.5 },
          callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${this.fmt(ctx.parsed.y ?? 0)}` },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: p.text } },
        y: { grid: { color: p.grid }, border: { display: false }, ticks: { color: p.text, callback: (v) => this.money.transform(Number(v), this.data()?.currency, true) } },
      },
    };
  }
}
