import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AccountsApi } from '@app/core/api/finance-api';
import { Account, AccountType } from '@app/core/models/models';
import { PreferencesService } from '@app/core/services/preferences.service';
import { ToastService } from '@app/core/services/toast.service';
import { SWATCHES } from '@app/core/utils';
import { ACCOUNT_TYPE_LABELS } from './account-labels';

const TYPE_ICONS: Record<AccountType, string> = {
  Bank: 'account_balance', Cash: 'payments', CreditCard: 'credit_card', Wallet: 'account_balance_wallet', Investment: 'trending_up', Loan: 'request_quote',
};

@Component({
  selector: 'ft-account-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ data ? 'Edit account' : 'New account' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <mat-form-field class="full-width">
          <mat-label>Name</mat-label>
          <input matInput formControlName="name" maxlength="100" required cdkFocusInitial placeholder="e.g. HDFC Savings" />
          @if (form.controls.name.invalid) { <mat-error>Name is required</mat-error> }
        </mat-form-field>
        <div class="ft-form-row">
          <mat-form-field>
            <mat-label>Type</mat-label>
            <mat-select formControlName="type">
              @for (t of types; track t) { <mat-option [value]="t"><mat-icon>{{ icons[t] }}</mat-icon>{{ labels[t] }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Currency</mat-label>
            <input matInput formControlName="currency" maxlength="3" class="upper" />
            @if (form.controls.currency.invalid) { <mat-error>3-letter code, e.g. INR</mat-error> }
          </mat-form-field>
        </div>
        <div class="ft-form-row">
          <mat-form-field>
            <mat-label>Opening balance</mat-label>
            <input matInput type="number" step="0.01" formControlName="openingBalance" />
            <mat-hint>Use a negative value for money owed</mat-hint>
          </mat-form-field>
          @if (type() === 'CreditCard') {
            <mat-form-field>
              <mat-label>Credit limit</mat-label>
              <input matInput type="number" min="0" step="0.01" formControlName="creditLimit" />
            </mat-form-field>
          }
        </div>
        <fieldset class="swatches">
          <legend>Colour</legend>
          @for (c of swatches; track c) {
            <button type="button" class="sw" [style.background]="c" [class.sel]="form.controls.color.value === c"
                    (click)="form.controls.color.setValue(c)" [attr.aria-label]="'Colour ' + c" [attr.aria-pressed]="form.controls.color.value === c"></button>
          }
        </fieldset>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">{{ data ? 'Save' : 'Create account' }}</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .upper { text-transform: uppercase; }
    .swatches { border: 0; padding: 0; margin: 8px 0 0; display: flex; flex-wrap: wrap; gap: 8px;
      legend { font-size: 13px; color: var(--ft-text-muted); margin-bottom: 8px; } }
    .sw { width: 30px; height: 30px; border-radius: 50%; border: 3px solid transparent; cursor: pointer; transition: transform .15s; }
    .sw:hover { transform: scale(1.1); }
    .sw.sel { border-color: var(--ft-surface); box-shadow: 0 0 0 2px var(--ft-text); }
  `,
})
export class AccountDialogComponent {
  readonly data = inject<Account | undefined>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<AccountDialogComponent>);
  private readonly api = inject(AccountsApi);
  private readonly toast = inject(ToastService);
  private readonly prefs = inject(PreferencesService);

  readonly types = Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[];
  readonly labels = ACCOUNT_TYPE_LABELS;
  readonly icons = TYPE_ICONS;
  readonly swatches = SWATCHES;
  readonly saving = signal(false);

  readonly form = inject(NonNullableFormBuilder).group({
    name: [this.data?.name ?? '', [Validators.required, Validators.maxLength(100)]],
    type: [this.data?.type ?? ('Bank' as AccountType)],
    currency: [this.data?.currency ?? this.prefs.settings().currency, [Validators.required, Validators.pattern(/^[A-Za-z]{3}$/)]],
    openingBalance: [this.data?.openingBalance ?? 0],
    creditLimit: [this.data?.creditLimit ?? (null as number | null)],
    color: [this.data?.color ?? SWATCHES[0]],
  });
  readonly type = toSignal(this.form.controls.type.valueChanges, { initialValue: this.form.controls.type.value });

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const body = {
      ...v,
      currency: v.currency.toUpperCase(),
      openingBalance: Number(v.openingBalance) || 0,
      creditLimit: v.type === 'CreditCard' && v.creditLimit ? Number(v.creditLimit) : null,
      icon: TYPE_ICONS[v.type],
      isArchived: this.data?.isArchived ?? false,
    };
    this.saving.set(true);
    (this.data ? this.api.update(this.data.id, body) : this.api.create(body)).subscribe({
      next: (a) => { this.toast.success(this.data ? 'Account updated' : 'Account created'); this.ref.close(a); },
      error: () => this.saving.set(false),
    });
  }
}
