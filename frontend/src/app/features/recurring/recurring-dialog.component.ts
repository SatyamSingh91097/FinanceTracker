import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { RecurringApi } from '@app/core/api/finance-api';
import { Account, Category, RecurrenceFrequency, RecurringTransaction, TransactionType } from '@app/core/models/models';
import { ToastService } from '@app/core/services/toast.service';
import { fromIsoDate, toIsoDate } from '@app/core/utils';

export interface RecurringDialogData { item?: RecurringTransaction; accounts: Account[]; categories: Category[]; }

@Component({
  selector: 'ft-recurring-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatDatepickerModule, MatButtonModule, MatButtonToggleModule, MatIconModule, MatSlideToggleModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ data.item ? 'Edit schedule' : 'New recurring transaction' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <mat-button-toggle-group formControlName="type" class="full-width" aria-label="Type" hideSingleSelectionIndicator>
          <mat-button-toggle value="Expense">Bill / expense</mat-button-toggle>
          <mat-button-toggle value="Income">Income</mat-button-toggle>
        </mat-button-toggle-group>
        <div class="ft-form-row top">
          <mat-form-field>
            <mat-label>Description</mat-label>
            <input matInput formControlName="description" maxlength="200" required placeholder="e.g. House rent" />
            @if (form.controls.description.invalid) { <mat-error>Required</mat-error> }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Amount</mat-label>
            <input matInput type="number" min="0.01" step="0.01" formControlName="amount" required />
            @if (form.controls.amount.invalid) { <mat-error>Enter a positive amount</mat-error> }
          </mat-form-field>
        </div>
        <div class="ft-form-row">
          <mat-form-field>
            <mat-label>Account</mat-label>
            <mat-select formControlName="accountId" required>
              @for (a of accounts; track a.id) { <mat-option [value]="a.id">{{ a.name }}</mat-option> }
            </mat-select>
          </mat-form-field>
          <mat-form-field>
            <mat-label>Category</mat-label>
            <mat-select formControlName="categoryId" required>
              @for (c of categoryOptions(); track c.id) { <mat-option [value]="c.id">{{ c.label }}</mat-option> }
            </mat-select>
            @if (form.controls.categoryId.invalid) { <mat-error>Choose a category</mat-error> }
          </mat-form-field>
        </div>
        <div class="ft-form-row">
          <mat-form-field>
            <mat-label>Repeats every</mat-label>
            <input matInput type="number" min="1" max="365" formControlName="interval" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Frequency</mat-label>
            <mat-select formControlName="frequency">
              <mat-option value="Daily">Day(s)</mat-option>
              <mat-option value="Weekly">Week(s)</mat-option>
              <mat-option value="Monthly">Month(s)</mat-option>
              <mat-option value="Yearly">Year(s)</mat-option>
            </mat-select>
          </mat-form-field>
        </div>
        <div class="ft-form-row">
          <mat-form-field>
            <mat-label>{{ data.item ? 'Starts / next due' : 'First date' }}</mat-label>
            <input matInput [matDatepicker]="sp" formControlName="startDate" required />
            <mat-datepicker-toggle matIconSuffix [for]="sp" /><mat-datepicker #sp />
          </mat-form-field>
          <mat-form-field>
            <mat-label>End date (optional)</mat-label>
            <input matInput [matDatepicker]="ep" formControlName="endDate" [min]="form.controls.startDate.value" />
            <mat-datepicker-toggle matIconSuffix [for]="ep" /><mat-datepicker #ep />
          </mat-form-field>
        </div>
        <mat-slide-toggle formControlName="autoCreate">Record automatically on the due date</mat-slide-toggle>
        <p class="ft-muted hint">{{ form.controls.autoCreate.value ? 'A transaction will be created for you on each due date.' : 'You will only get a reminder; record the payment yourself.' }}</p>
        <mat-form-field class="full-width">
          <mat-label>Remind me (days before)</mat-label>
          <input matInput type="number" min="0" max="30" formControlName="reminderDaysBefore" />
          <mat-hint>Applies to bills / expenses</mat-hint>
        </mat-form-field>
        @if (data.item) { <mat-slide-toggle formControlName="isActive">Active</mat-slide-toggle> }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Save</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `mat-button-toggle-group mat-button-toggle { flex: 1; } .hint { font-size: 12.5px; margin: -6px 0 4px; }`,
})
export class RecurringDialogComponent {
  readonly data = inject<RecurringDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<RecurringDialogComponent>);
  private readonly api = inject(RecurringApi);
  private readonly toast = inject(ToastService);
  readonly accounts = this.data.accounts.filter((a) => !a.isArchived);
  readonly saving = signal(false);

  private readonly i = this.data.item;
  readonly form = inject(NonNullableFormBuilder).group({
    type: [this.i?.type ?? ('Expense' as TransactionType)],
    description: [this.i?.description ?? '', [Validators.required, Validators.maxLength(200)]],
    amount: [this.i?.amount ?? (null as unknown as number), [Validators.required, Validators.min(0.01)]],
    accountId: [this.i?.accountId ?? this.accounts[0]?.id ?? '', Validators.required],
    categoryId: [this.i?.categoryId ?? '', Validators.required],
    frequency: [this.i?.frequency ?? ('Monthly' as RecurrenceFrequency)],
    interval: [this.i?.interval ?? 1, [Validators.required, Validators.min(1), Validators.max(365)]],
    startDate: [this.i ? fromIsoDate(this.i.startDate) : new Date(), Validators.required],
    endDate: [this.i?.endDate ? fromIsoDate(this.i.endDate) : (null as Date | null)],
    autoCreate: [this.i?.autoCreate ?? true],
    reminderDaysBefore: [this.i?.reminderDaysBefore ?? 2, [Validators.min(0), Validators.max(30)]],
    isActive: [this.i?.isActive ?? true],
  });
  private readonly type = toSignal(this.form.controls.type.valueChanges, { initialValue: this.form.controls.type.value });
  readonly categoryOptions = computed(() =>
    this.data.categories.filter((c) => c.type === this.type())
      .flatMap((c) => [{ id: c.id, label: c.name }, ...c.children.map((s) => ({ id: s.id, label: `${c.name} › ${s.name}` }))]),
  );

  constructor() {
    this.form.controls.type.valueChanges.subscribe(() => {
      if (!this.categoryOptions().some((c) => c.id === this.form.controls.categoryId.value)) {
        this.form.controls.categoryId.setValue('');
      }
    });
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const body = {
      ...v, amount: Number(v.amount), interval: Number(v.interval), reminderDaysBefore: Number(v.reminderDaysBefore),
      startDate: toIsoDate(v.startDate), endDate: v.endDate ? toIsoDate(v.endDate) : null,
    };
    this.saving.set(true);
    (this.i ? this.api.update(this.i.id, body) : this.api.create(body)).subscribe({
      next: (r) => { this.toast.success('Schedule saved'); this.ref.close(r); },
      error: () => this.saving.set(false),
    });
  }
}
