import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { debounceTime, distinctUntilChanged, forkJoin, map } from 'rxjs';
import { AccountsApi, CategoriesApi, TransactionsApi } from '@app/core/api/finance-api';
import { Account, Category, PagedResult, Transaction, TransactionQuery, TransactionType } from '@app/core/models/models';
import { AuthService } from '@app/core/services/auth.service';
import { ConfirmService } from '@app/core/services/confirm.service';
import { ToastService } from '@app/core/services/toast.service';
import { saveBlob, toIsoDate } from '@app/core/utils';
import { EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonComponent } from '@app/shared/components/states.component';
import { AppDatePipe } from '@app/shared/pipes/app-date.pipe';
import { MoneyPipe } from '@app/shared/pipes/money.pipe';
import { ImportDialogComponent } from './import-dialog.component';
import { TransactionDialogComponent, TransactionDialogData } from './transaction-dialog.component';

@Component({
  selector: 'ft-transactions',
  standalone: true,
  imports: [
    ReactiveFormsModule, MatTableModule, MatPaginatorModule, MatSortModule, MatFormFieldModule, MatInputModule, MatSelectModule,
    MatDatepickerModule, MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule,
    PageHeaderComponent, SkeletonComponent, EmptyStateComponent, ErrorStateComponent, MoneyPipe, AppDatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transactions.component.html',
  styleUrl: './transactions.component.scss',
})
export class TransactionsComponent implements OnInit {
  private readonly api = inject(TransactionsApi);
  private readonly accountsApi = inject(AccountsApi);
  private readonly categoriesApi = inject(CategoriesApi);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);

  /** ?new=1 opens the create dialog (used by the dashboard button). */
  readonly new = input<string>();

  readonly isMobile = toSignal(inject(BreakpointObserver).observe('(max-width: 767px)').pipe(map((r) => r.matches)), { initialValue: false });
  readonly columns = ['date', 'description', 'category', 'account', 'amount', 'actions'];

  readonly result = signal<PagedResult<Transaction> | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly exporting = signal(false);
  readonly accounts = signal<Account[]>([]);
  readonly categories = signal<Category[]>([]);

  private query: TransactionQuery = { page: 1, pageSize: 20, sortBy: 'date', sortDir: 'desc' };

  readonly filters = inject(NonNullableFormBuilder).group({
    search: [''],
    type: ['' as TransactionType | ''],
    accountId: [''],
    categoryId: [''],
    from: [null as Date | null],
    to: [null as Date | null],
  });

  ngOnInit(): void {
    forkJoin([this.accountsApi.list(true), this.categoriesApi.tree()]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ([a, c]) => {
        this.accounts.set(a);
        this.categories.set(c);
        if (this.new()) { this.openDialog(); this.router.navigate([], { queryParams: {}, replaceUrl: true }); }
      },
    });

    this.filters.valueChanges
      .pipe(debounceTime(350), map((v) => JSON.stringify(v)), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => { this.query = { ...this.query, page: 1 }; this.load(); });

    this.load();
  }

  get hasFilters(): boolean {
    const v = this.filters.getRawValue();
    return !!(v.search || v.type || v.accountId || v.categoryId || v.from || v.to);
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.list(this.buildQuery()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => { this.result.set(r); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); },
    });
  }

  onPage(e: PageEvent): void {
    this.query = { ...this.query, page: e.pageIndex + 1, pageSize: e.pageSize };
    this.load();
  }

  onSort(s: Sort): void {
    this.query = { ...this.query, page: 1, sortBy: (s.active as TransactionQuery['sortBy']) || 'date', sortDir: s.direction || 'desc' };
    this.load();
  }

  clearFilters(): void {
    this.filters.reset();
  }

  openDialog(transaction?: Transaction): void {
    if (!this.accounts().length) {
      this.toast.info('Create an account first.');
      this.router.navigate(['/accounts']);
      return;
    }
    const data: TransactionDialogData = { transaction, accounts: this.accounts(), categories: this.categories() };
    this.dialog.open(TransactionDialogComponent, { data, width: '620px', maxHeight: '92vh' })
      .afterClosed().subscribe((saved) => saved && this.load());
  }

  openImport(): void {
    this.dialog.open(ImportDialogComponent, { width: '560px' }).afterClosed().subscribe((changed) => changed && this.load());
  }

  remove(t: Transaction): void {
    this.confirm.ask({ title: 'Delete transaction?', message: `"${t.description}" will be removed. This can't be undone from the app.`, confirmText: 'Delete', danger: true })
      .subscribe((ok) => {
        if (!ok) return;
        this.api.delete(t.id).subscribe(() => { this.toast.success('Transaction deleted'); this.load(); });
      });
  }

  exportCsv(): void {
    this.exporting.set(true);
    this.api.exportCsv(this.buildQuery()).subscribe({
      next: (b) => { saveBlob(b, `transactions-${toIsoDate(new Date())}.csv`); this.exporting.set(false); },
      error: () => this.exporting.set(false),
    });
  }

  private buildQuery(): TransactionQuery {
    const v = this.filters.getRawValue();
    return {
      ...this.query,
      search: v.search || null,
      type: v.type || null,
      accountId: v.accountId || null,
      categoryId: v.categoryId || null,
      from: v.from ? toIsoDate(v.from) : null,
      to: v.to ? toIsoDate(v.to) : null,
    };
  }
}
