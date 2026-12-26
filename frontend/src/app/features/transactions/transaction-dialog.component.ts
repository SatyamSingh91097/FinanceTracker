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
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { HttpErrorResponse } from '@angular/common/http';
import { switchMap, of, forkJoin } from 'rxjs';
import { TransactionsApi } from '@app/core/api/finance-api';
import { Account, Attachment, Category, Transaction, TransactionType } from '@app/core/models/models';
import { serverFieldErrors } from '@app/core/interceptors/error.interceptor';
import { ToastService } from '@app/core/services/toast.service';
import { fromIsoDate, saveBlob, toIsoDate } from '@app/core/utils';

export interface TransactionDialogData {
  transaction?: Transaction;
  accounts: Account[];
  categories: Category[];
}

const MAX_FILE = 5 * 1024 * 1024;
const ALLOWED = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

@Component({
  selector: 'ft-transaction-dialog',
  standalone: true,
  imports: [
    ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatDatepickerModule,
    MatButtonModule, MatButtonToggleModule, MatIconModule, MatProgressSpinnerModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ isEdit ? 'Edit transaction' : 'New transaction' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <mat-button-toggle-group formControlName="type" class="type-toggle" aria-label="Transaction type" hideSingleSelectionIndicator>
          <mat-button-toggle value="Expense"><mat-icon>north_east</mat-icon> Expense</mat-button-toggle>
          <mat-button-toggle value="Income"><mat-icon>south_west</mat-icon> Income</mat-button-toggle>
        </mat-button-toggle-group>

        <div class="ft-form-row">
          <mat-form-field>
            <mat-label>Amount</mat-label>
            <input matInput type="number" inputmode="decimal" min="0.01" step="0.01" formControlName="amount" required cdkFocusInitial />
            @if (form.controls.amount.hasError('server')) { <mat-error>{{ form.controls.amount.getError('server') }}</mat-error> }
            @else if (form.controls.amount.invalid) { <mat-error>Enter an amount greater than 0</mat-error> }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Date</mat-label>
            <input matInput [matDatepicker]="picker" formControlName="date" required />
            <mat-datepicker-toggle matIconSuffix [for]="picker" />
            <mat-datepicker #picker />
            @if (form.controls.date.invalid) { <mat-error>Pick a date</mat-error> }
          </mat-form-field>
        </div>

        <mat-form-field class="full-width">
          <mat-label>Description</mat-label>
          <input matInput formControlName="description" maxlength="200" required />
          @if (form.controls.description.invalid) { <mat-error>Description is required</mat-error> }
        </mat-form-field>

        <div class="ft-form-row">
          <mat-form-field>
            <mat-label>Account</mat-label>
            <mat-select formControlName="accountId" required>
              @for (a of activeAccounts; track a.id) { <mat-option [value]="a.id">{{ a.name }}</mat-option> }
            </mat-select>
            @if (form.controls.accountId.invalid) { <mat-error>Choose an account</mat-error> }
          </mat-form-field>
          <mat-form-field>
            <mat-label>Category</mat-label>
            <mat-select formControlName="categoryId" required>
              @for (c of categoryOptions(); track c.id) {
                <mat-option [value]="c.id">
                  <span class="opt"><mat-icon [style.color]="c.color">{{ c.icon }}</mat-icon>{{ c.label }}</span>
                </mat-option>
              }
            </mat-select>
            @if (form.controls.categoryId.invalid) { <mat-error>Choose a category</mat-error> }
          </mat-form-field>
        </div>

        <mat-form-field class="full-width">
          <mat-label>Notes (optional)</mat-label>
          <textarea matInput formControlName="notes" rows="2" maxlength="1000"></textarea>
        </mat-form-field>

        <section class="attachments" aria-label="Attachments">
          <div class="att-head">
            <span>Receipts & attachments</span>
            <button mat-stroked-button type="button" (click)="fileInput.click()"><mat-icon>attach_file</mat-icon>Add file</button>
            <input #fileInput type="file" hidden accept=".png,.jpg,.jpeg,.webp,.pdf" multiple (change)="onFiles($event)" />
          </div>
          @for (a of existing(); track a.id) {
            <div class="att">
              <mat-icon aria-hidden="true">{{ a.contentType === 'application/pdf' ? 'picture_as_pdf' : 'image' }}</mat-icon>
              <button type="button" class="link" (click)="download(a)">{{ a.fileName }}</button>
              <span class="ft-muted">{{ (a.sizeBytes / 1024).toFixed(0) }} KB</span>
              <button mat-icon-button type="button" (click)="removeExisting(a)" [attr.aria-label]="'Remove ' + a.fileName"><mat-icon>close</mat-icon></button>
            </div>
          }
          @for (f of pending(); track f.name) {
            <div class="att pending">
              <mat-icon aria-hidden="true">upload_file</mat-icon><span>{{ f.name }}</span><span class="ft-muted">will upload on save</span>
              <button mat-icon-button type="button" (click)="removePending(f)" [attr.aria-label]="'Remove ' + f.name"><mat-icon>close</mat-icon></button>
            </div>
          }
          @if (!existing().length && !pending().length) { <p class="ft-muted none">PNG, JPG, WEBP or PDF up to 5 MB.</p> }
        </section>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">
          @if (saving()) { <mat-spinner diameter="18" /> } {{ isEdit ? 'Save changes' : 'Add transaction' }}
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .type-toggle { width: 100%; mat-button-toggle { flex: 1; } }
    .opt { display: inline-flex; align-items: center; gap: 10px; mat-icon { font-size: 18px; width: 18px; height: 18px; } }
    .attachments { border: 1px dashed var(--ft-border-strong); border-radius: 12px; padding: 14px; }
    .att-head { display: flex; align-items: center; justify-content: space-between; font-weight: 600; font-size: 14px; }
    .att { display: flex; align-items: center; gap: 8px; font-size: 13.5px; padding: 4px 0; }
    .att .link { background: none; border: 0; color: var(--ft-primary); cursor: pointer; padding: 0; font: inherit; text-align: left; flex: 1; }
    .pending span:nth-child(2) { flex: 1; }
    .none { margin: 8px 0 0; font-size: 13px; }
    mat-spinner { display: inline-block; margin-right: 8px; }
  `,
})
export class TransactionDialogComponent {
  private readonly data = inject<TransactionDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<TransactionDialogComponent>);
  private readonly api = inject(TransactionsApi);
  private readonly toast = inject(ToastService);

  readonly isEdit = !!this.data.transaction;
  readonly activeAccounts = this.data.accounts.filter((a) => !a.isArchived || a.id === this.data.transaction?.accountId);
  readonly saving = signal(false);
  readonly existing = signal<Attachment[]>(this.data.transaction?.attachments ?? []);
  readonly pending = signal<File[]>([]);
  private readonly removed: string[] = [];

  readonly form = inject(NonNullableFormBuilder).group({
    type: [this.data.transaction?.type ?? ('Expense' as TransactionType), Validators.required],
    amount: [this.data.transaction?.amount ?? (null as unknown as number), [Validators.required, Validators.min(0.01)]],
    date: [this.data.transaction ? fromIsoDate(this.data.transaction.date) : new Date(), Validators.required],
    description: [this.data.transaction?.description ?? '', [Validators.required, Validators.maxLength(200)]],
    accountId: [this.data.transaction?.accountId ?? this.activeAccounts[0]?.id ?? '', Validators.required],
    categoryId: [this.data.transaction?.categoryId ?? '', Validators.required],
    notes: [this.data.transaction?.notes ?? ''],
  });

  private readonly type = toSignal(this.form.controls.type.valueChanges, { initialValue: this.form.controls.type.value });

  /** Flattened, indented category list filtered by the selected type. */
  readonly categoryOptions = computed(() =>
    this.data.categories
      .filter((c) => c.type === this.type())
      .flatMap((c) => [
        { id: c.id, label: c.name, icon: c.icon, color: c.color },
        ...c.children.map((ch) => ({ id: ch.id, label: `${c.name} › ${ch.name}`, icon: ch.icon, color: ch.color })),
      ]),
  );

  constructor() {
    // Clear a category that doesn't match the newly selected type.
    this.form.controls.type.valueChanges.subscribe(() => {
      if (!this.categoryOptions().some((c) => c.id === this.form.controls.categoryId.value)) this.form.controls.categoryId.setValue('');
    });
  }

  onFiles(e: Event): void {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    for (const f of files) {
      if (!ALLOWED.includes(f.type)) { this.toast.error(`${f.name}: only PNG, JPG, WEBP or PDF.`); continue; }
      if (f.size > MAX_FILE) { this.toast.error(`${f.name} is larger than 5 MB.`); continue; }
      this.pending.update((p) => [...p, f]);
    }
    input.value = '';
  }

  removePending(f: File): void {
    this.pending.update((p) => p.filter((x) => x !== f));
  }

  removeExisting(a: Attachment): void {
    this.removed.push(a.id);
    this.existing.update((list) => list.filter((x) => x.id !== a.id));
  }

  download(a: Attachment): void {
    this.api.downloadAttachment(a.id).subscribe((b) => saveBlob(b, a.fileName));
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    const body = { ...v, amount: Number(v.amount), date: toIsoDate(v.date), notes: v.notes || null };
    this.saving.set(true);

    const save$ = this.isEdit ? this.api.update(this.data.transaction!.id, body) : this.api.create(body);
    save$.pipe(
      switchMap((tx) => {
        const ops = [
          ...this.pending().map((f) => this.api.uploadAttachment(tx.id, f)),
          ...this.removed.map((id) => this.api.deleteAttachment(id)),
        ];
        return ops.length ? forkJoin(ops).pipe(switchMap(() => of(tx))) : of(tx);
      }),
    ).subscribe({
      next: (tx) => {
        this.toast.success(this.isEdit ? 'Transaction updated' : 'Transaction added');
        this.ref.close(tx);
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        for (const [k, msg] of Object.entries(serverFieldErrors(err))) this.form.get(k)?.setErrors({ server: msg });
      },
    });
  }
}
