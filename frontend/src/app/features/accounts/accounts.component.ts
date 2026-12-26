import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { AccountsApi } from '@app/core/api/finance-api';
import { Account } from '@app/core/models/models';
import { AuthService } from '@app/core/services/auth.service';
import { ConfirmService } from '@app/core/services/confirm.service';
import { ToastService } from '@app/core/services/toast.service';
import { EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonComponent } from '@app/shared/components/states.component';
import { Tilt3dDirective } from '@app/shared/directives/tilt-3d.directive';
import { MoneyPipe } from '@app/shared/pipes/money.pipe';
import { AccountDialogComponent } from './account-dialog.component';
import { ACCOUNT_TYPE_LABELS } from './account-labels';


@Component({
  selector: 'ft-accounts',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatSlideToggleModule, PageHeaderComponent, SkeletonComponent, EmptyStateComponent, ErrorStateComponent, MoneyPipe, Tilt3dDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ft-page">
      <ft-page-header title="Accounts & wallets" subtitle="Bank accounts, cash, cards and wallets with live balances.">
        <mat-slide-toggle [checked]="showArchived()" (change)="showArchived.set($event.checked); load()">Show archived</mat-slide-toggle>
        @if (auth.canWrite()) { <button mat-flat-button (click)="open()"><mat-icon>add</mat-icon>Add account</button> }
      </ft-page-header>

      @if (failed() && !loaded()) {
        <div class="ft-card"><ft-error-state (retry)="load()" /></div>
      } @else if (loading() && !loaded()) {
        <div class="ft-grid ft-grid--3">@for (i of [1,2,3]; track i) { <div class="ft-card"><ft-skeleton [lines]="4" [height]="18" /></div> }</div>
      } @else if (!accounts().length) {
        <div class="ft-card" [class.ft-refreshing]="loading()">
          <ft-empty-state icon="account_balance_wallet" title="No accounts yet" message="Add where your money lives — a bank account, cash, a credit card or a wallet."
            [actionText]="auth.canWrite() ? 'Add account' : undefined" (action)="open()" />
        </div>
      } @else {
        <div [class.ft-refreshing]="loading()">
        <div class="ft-card net" ftTilt3d [maxTilt]="2.5" [liftScale]="1.005">
          <div class="ft-3d-pop"><span class="ft-muted">Net worth across active accounts</span><strong>{{ total() | money }}</strong></div>
          <span class="ft-chip ft-3d-pop">{{ accounts().length }} accounts</span>
        </div>
        <div class="ft-grid ft-grid--3 ft-stagger">
          @for (a of accounts(); track a.id) {
            <article class="ft-card ft-card--hover acc" ftTilt3d [maxTilt]="6" [liftScale]="1.015" [class.archived]="a.isArchived" [style.--accent]="a.color">
              <div class="acc-top">
                <span class="ft-cat-icon ft-3d-pop" [style.background]="a.color + '22'" [style.color]="a.color"><mat-icon aria-hidden="true">{{ a.icon }}</mat-icon></span>
                <div class="acc-name"><strong>{{ a.name }}</strong><span class="ft-muted">{{ labels[a.type] }} · {{ a.currency }}</span></div>
                @if (auth.canWrite()) {
                  <button mat-icon-button [matMenuTriggerFor]="m" [attr.aria-label]="'Actions for ' + a.name"><mat-icon>more_vert</mat-icon></button>
                  <mat-menu #m="matMenu">
                    <button mat-menu-item (click)="open(a)"><mat-icon>edit</mat-icon>Edit</button>
                    <button mat-menu-item (click)="toggleArchive(a)"><mat-icon>{{ a.isArchived ? 'unarchive' : 'archive' }}</mat-icon>{{ a.isArchived ? 'Restore' : 'Archive' }}</button>
                    <button mat-menu-item (click)="remove(a)" [disabled]="a.transactionCount > 0"><mat-icon>delete</mat-icon>Delete</button>
                  </mat-menu>
                }
              </div>
              <div class="balance ft-3d-pop" [class.neg]="a.currentBalance < 0">{{ a.currentBalance | money: a.currency }}</div>
              @if (a.type === 'CreditCard' && a.creditLimit) {
                <div class="limit">
                  <div class="bar"><div [style.width.%]="usage(a)" [class.high]="usage(a) > 80"></div></div>
                  <span class="ft-muted">{{ usage(a) }}% of {{ a.creditLimit | money: a.currency }} limit used</span>
                </div>
              } @else {
                <span class="ft-muted small">{{ a.transactionCount }} transactions{{ a.isArchived ? ' · archived' : '' }}</span>
              }
            </article>
          }
        </div>
        </div>
      }
    </div>
  `,
  styles: `
    .net {
      display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px;
      background: radial-gradient(360px 180px at 95% 0%, var(--ft-primary-soft), transparent 70%), var(--ft-surface);
      div { display: flex; flex-direction: column; gap: 4px; }
      strong { font-family: 'Plus Jakarta Sans', Inter, sans-serif; font-size: 32px; font-weight: 800; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
    }
    .acc {
      position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 16px;
      background: radial-gradient(240px 150px at 105% -15%, color-mix(in srgb, var(--accent) 13%, transparent), transparent 70%), var(--ft-surface);
    }
    .acc::before { content: ''; position: absolute; inset: 0 0 auto 0; height: 3px; background: var(--accent); opacity: .9; }
    .acc.archived { opacity: .6; }
    .acc-top { display: flex; align-items: center; gap: 12px; }
    .acc-name { flex: 1; display: flex; flex-direction: column; min-width: 0; strong { font-size: 15px; } span { font-size: 12.5px; } }
    .balance { font-family: 'Plus Jakarta Sans', Inter, sans-serif; font-size: 26px; font-weight: 800; letter-spacing: -0.025em; font-variant-numeric: tabular-nums; }
    .balance.neg { color: var(--ft-danger); }
    .small { font-size: 12.5px; }
    .limit { display: grid; gap: 7px; font-size: 12.5px; }
    .bar { height: 7px; border-radius: 999px; background: var(--ft-surface-2); overflow: hidden;
      div { height: 100%; background: var(--ft-primary); border-radius: 999px; transition: width .5s var(--ft-ease); } .high { background: var(--ft-danger); } }
  `,
})
export class AccountsComponent implements OnInit {
  private readonly api = inject(AccountsApi);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);
  readonly labels = ACCOUNT_TYPE_LABELS;

  readonly accounts = signal<Account[]>([]);
  readonly loading = signal(true);
  readonly loaded = signal(false);
  readonly failed = signal(false);
  readonly showArchived = signal(false);
  readonly total = computed(() => this.accounts().filter((a) => !a.isArchived).reduce((s, a) => s + a.currentBalance, 0));

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.list(this.showArchived()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (a) => { this.accounts.set(a); this.loaded.set(true); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); },
    });
  }

  /** Credit card: a negative balance means money owed. */
  usage(a: Account): number {
    if (!a.creditLimit) return 0;
    return Math.min(100, Math.round((Math.max(0, -a.currentBalance) / a.creditLimit) * 100));
  }

  open(account?: Account): void {
    this.dialog.open(AccountDialogComponent, { data: account, width: '520px' }).afterClosed().subscribe((r) => r && this.load());
  }

  toggleArchive(a: Account): void {
    const { id, currentBalance, transactionCount, ...rest } = a;
    void currentBalance; void transactionCount;
    this.api.update(id, { ...rest, isArchived: !a.isArchived }).subscribe(() => {
      this.toast.success(a.isArchived ? 'Account restored' : 'Account archived');
      this.load();
    });
  }

  remove(a: Account): void {
    this.confirm.ask({ title: 'Delete account?', message: `"${a.name}" will be deleted.`, confirmText: 'Delete', danger: true }).subscribe((ok) => {
      if (ok) this.api.delete(a.id).subscribe(() => { this.toast.success('Account deleted'); this.load(); });
    });
  }
}
