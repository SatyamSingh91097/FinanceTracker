import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSliderModule } from '@angular/material/slider';
import { BudgetsApi } from '@app/core/api/finance-api';
import { Budget, BudgetPeriod, Category } from '@app/core/models/models';
import { ToastService } from '@app/core/services/toast.service';
import { MONTHS } from '@app/core/utils';

export interface BudgetDialogData { budget?: Budget; categories: Category[]; year: number; month: number; defaultAlert: number; }

@Component({
  selector: 'ft-budget-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatButtonToggleModule, MatIconModule, MatSliderModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ data.budget ? 'Edit budget' : 'New budget' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <mat-button-toggle-group formControlName="period" class="full-width" aria-label="Budget period" hideSingleSelectionIndicator>
          <mat-button-toggle value="Monthly">Monthly</mat-button-toggle>
          <mat-button-toggle value="Yearly">Yearly</mat-button-toggle>
        </mat-button-toggle-group>
        <mat-form-field class="full-width top">
          <mat-label>Expense category</mat-label>
          <mat-select formControlName="categoryId" required>
            @for (c of data.categories; track c.id) {
              <mat-option [value]="c.id">{{ c.name }}</mat-option>
              @for (s of c.children; track s.id) { <mat-option [value]="s.id"><span class="sub-opt">{{ s.name }}</span></mat-option> }
            }
          </mat-select>
          <mat-hint>A budget on a parent also counts its sub-categories.</mat-hint>
          @if (form.controls.categoryId.invalid) { <mat-error>Choose a category</mat-error> }
        </mat-form-field>
        <mat-form-field class="full-width">
          <mat-label>Limit</mat-label>
          <input matInput type="number" min="1" step="0.01" formControlName="amount" required />
          @if (form.controls.amount.invalid) { <mat-error>Enter a positive amount</mat-error> }
        </mat-form-field>
        <div class="ft-form-row">
          <mat-form-field>
            <mat-label>Year</mat-label>
            <input matInput type="number" formControlName="year" min="2000" max="2100" />
          </mat-form-field>
          @if (period() === 'Monthly') {
            <mat-form-field>
              <mat-label>Month</mat-label>
              <mat-select formControlName="month">
                @for (m of months; track m; let i = $index) { <mat-option [value]="i + 1">{{ m }}</mat-option> }
              </mat-select>
            </mat-form-field>
          }
        </div>
        <label class="slider-label" for="alert">Alert me at <strong>{{ form.controls.alertThresholdPercent.value }}%</strong> of the limit</label>
        <mat-slider min="50" max="100" step="5" discrete class="full-width">
          <input matSliderThumb id="alert" formControlName="alertThresholdPercent" />
        </mat-slider>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Save budget</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    mat-button-toggle-group mat-button-toggle { flex: 1; }
    .sub-opt { padding-left: 16px; color: var(--ft-text-muted); }
    .slider-label { font-size: 13.5px; color: var(--ft-text-muted); margin-top: 4px; }
  `,
})
export class BudgetDialogComponent {
  readonly data = inject<BudgetDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<BudgetDialogComponent>);
  private readonly api = inject(BudgetsApi);
  private readonly toast = inject(ToastService);
  readonly months = MONTHS;
  readonly saving = signal(false);

  readonly form = inject(NonNullableFormBuilder).group({
    period: [this.data.budget?.period ?? ('Monthly' as BudgetPeriod)],
    categoryId: [this.data.budget?.categoryId ?? '', Validators.required],
    amount: [this.data.budget?.amount ?? (null as unknown as number), [Validators.required, Validators.min(0.01)]],
    year: [this.data.budget?.year ?? this.data.year, [Validators.required, Validators.min(2000), Validators.max(2100)]],
    month: [this.data.budget?.month ?? this.data.month],
    alertThresholdPercent: [this.data.budget?.alertThresholdPercent ?? this.data.defaultAlert],
  });
  readonly period = toSignal(this.form.controls.period.valueChanges, { initialValue: this.form.controls.period.value });

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const body = { ...v, amount: Number(v.amount), year: Number(v.year), month: v.period === 'Monthly' ? v.month : null };
    this.saving.set(true);
    (this.data.budget ? this.api.update(this.data.budget.id, body) : this.api.create(body)).subscribe({
      next: (b) => { this.toast.success('Budget saved'); this.ref.close(b); },
      error: () => this.saving.set(false),
    });
  }
}
