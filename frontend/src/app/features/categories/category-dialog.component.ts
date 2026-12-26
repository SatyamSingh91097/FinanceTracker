import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { CategoriesApi } from '@app/core/api/finance-api';
import { Category, TransactionType } from '@app/core/models/models';
import { ToastService } from '@app/core/services/toast.service';
import { CATEGORY_ICONS, SWATCHES } from '@app/core/utils';

export interface CategoryDialogData { category?: Category; parents: Category[]; type: TransactionType; parentId?: string; }

@Component({
  selector: 'ft-category-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatButtonToggleModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ data.category ? 'Edit category' : 'New category' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <div class="preview">
          <span class="ft-cat-icon big" [style.background]="form.controls.color.value + '22'" [style.color]="form.controls.color.value">
            <mat-icon aria-hidden="true">{{ form.controls.icon.value }}</mat-icon>
          </span>
          <mat-button-toggle-group formControlName="type" aria-label="Category type" hideSingleSelectionIndicator>
            <mat-button-toggle value="Expense">Expense</mat-button-toggle>
            <mat-button-toggle value="Income">Income</mat-button-toggle>
          </mat-button-toggle-group>
        </div>
        <mat-form-field class="full-width">
          <mat-label>Name</mat-label>
          <input matInput formControlName="name" maxlength="60" required cdkFocusInitial />
          @if (form.controls.name.invalid) { <mat-error>Name is required</mat-error> }
        </mat-form-field>
        <mat-form-field class="full-width">
          <mat-label>Parent category (optional)</mat-label>
          <mat-select formControlName="parentId">
            <mat-option [value]="null">None — top level</mat-option>
            @for (p of parentOptions(); track p.id) { <mat-option [value]="p.id">{{ p.name }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <fieldset class="picker">
          <legend>Icon</legend>
          @for (i of icons; track i) {
            <button type="button" class="ic" [class.sel]="form.controls.icon.value === i" (click)="form.controls.icon.setValue(i)"
                    [attr.aria-label]="i" [attr.aria-pressed]="form.controls.icon.value === i"><mat-icon>{{ i }}</mat-icon></button>
          }
        </fieldset>
        <fieldset class="picker">
          <legend>Colour</legend>
          @for (c of swatches; track c) {
            <button type="button" class="sw" [style.background]="c" [class.sel]="form.controls.color.value === c"
                    (click)="form.controls.color.setValue(c)" [attr.aria-label]="'Colour ' + c" [attr.aria-pressed]="form.controls.color.value === c"></button>
          }
        </fieldset>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Save</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .preview { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
    .big { width: 52px; height: 52px; border-radius: 14px; mat-icon { font-size: 28px; width: 28px; height: 28px; } }
    .picker { border: 0; padding: 0; margin: 0 0 16px; display: flex; flex-wrap: wrap; gap: 6px;
      legend { font-size: 13px; color: var(--ft-text-muted); margin-bottom: 8px; } }
    .ic { width: 38px; height: 38px; border-radius: 10px; border: 1px solid var(--ft-border); background: var(--ft-surface); color: var(--ft-text-muted); cursor: pointer; display: grid; place-items: center; }
    .ic.sel { background: var(--ft-primary-soft); color: var(--ft-primary); border-color: var(--ft-primary); }
    .sw { width: 28px; height: 28px; border-radius: 50%; border: 3px solid transparent; cursor: pointer; }
    .sw.sel { border-color: var(--ft-surface); box-shadow: 0 0 0 2px var(--ft-text); }
  `,
})
export class CategoryDialogComponent {
  readonly data = inject<CategoryDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<CategoryDialogComponent>);
  private readonly api = inject(CategoriesApi);
  private readonly toast = inject(ToastService);
  readonly icons = CATEGORY_ICONS;
  readonly swatches = SWATCHES;
  readonly saving = signal(false);

  readonly form = inject(NonNullableFormBuilder).group({
    name: [this.data.category?.name ?? '', [Validators.required, Validators.maxLength(60)]],
    type: [this.data.category?.type ?? this.data.type],
    icon: [this.data.category?.icon ?? 'category'],
    color: [this.data.category?.color ?? SWATCHES[0]],
    parentId: [this.data.category?.parentId ?? this.data.parentId ?? (null as string | null)],
  });
  private readonly type = toSignal(this.form.controls.type.valueChanges, { initialValue: this.form.controls.type.value });

  /** Only top-level categories of the same type, excluding itself. */
  readonly parentOptions = computed(() =>
    this.data.parents.filter((p) => p.type === this.type() && p.id !== this.data.category?.id),
  );

  constructor() {
    this.form.controls.type.valueChanges.subscribe(() => {
      if (!this.parentOptions().some((p) => p.id === this.form.controls.parentId.value)) {
        this.form.controls.parentId.setValue(null);
      }
    });
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.saving.set(true);
    const body = this.form.getRawValue();
    (this.data.category ? this.api.update(this.data.category.id, body) : this.api.create(body)).subscribe({
      next: (c) => { this.toast.success('Category saved'); this.ref.close(c); },
      error: () => this.saving.set(false),
    });
  }
}
