import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { TransactionsApi } from '@app/core/api/finance-api';
import { ImportResult } from '@app/core/models/models';
import { saveBlob } from '@app/core/utils';

const TEMPLATE = 'Date,Type,Amount,Account,Category,Description,Notes\n2026-01-01,Income,50000,HDFC Savings,Salary,January salary,\n2026-01-03,Expense,1250.50,Cash,Groceries,Weekly groceries,Optional note\n';

@Component({
  selector: 'ft-import-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatProgressBarModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Import transactions</h2>
    <mat-dialog-content>
      @if (!result()) {
        <p class="ft-muted">Upload a CSV with columns <code>Date, Type, Amount, Account, Category, Description, Notes</code>.
          Account and category names must match existing ones. Dates: <code>yyyy-MM-dd</code> or <code>dd/MM/yyyy</code>.</p>
        <button mat-button (click)="downloadTemplate()"><mat-icon>download</mat-icon>Download template</button>

        <label class="drop" [class.over]="dragOver()" (dragover)="$event.preventDefault(); dragOver.set(true)"
               (dragleave)="dragOver.set(false)" (drop)="onDrop($event)">
          <mat-icon aria-hidden="true">upload_file</mat-icon>
          <span>{{ file()?.name ?? 'Drop a CSV here or click to browse' }}</span>
          <input type="file" accept=".csv,text/csv" (change)="onPick($event)" class="visually-hidden" />
        </label>
        @if (uploading()) { <mat-progress-bar mode="indeterminate" /> }
      } @else {
        <div class="summary">
          <div class="ft-chip ft-chip--success"><mat-icon>check_circle</mat-icon>{{ result()!.imported }} imported</div>
          @if (result()!.skipped) { <div class="ft-chip ft-chip--warning"><mat-icon>warning</mat-icon>{{ result()!.skipped }} skipped</div> }
        </div>
        @if (result()!.errors.length) {
          <ul class="errors" aria-label="Import errors">
            @for (e of result()!.errors.slice(0, 50); track $index) { <li>{{ e }}</li> }
          </ul>
          @if (result()!.errors.length > 50) { <p class="ft-muted">…and {{ result()!.errors.length - 50 }} more.</p> }
        }
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (!result()) {
        <button mat-button mat-dialog-close>Cancel</button>
        <button mat-flat-button [disabled]="!file() || uploading()" (click)="upload()">Import</button>
      } @else {
        <button mat-flat-button [mat-dialog-close]="result()!.imported > 0">Done</button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    .drop { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 32px; margin: 12px 0; cursor: pointer;
            border: 2px dashed var(--ft-border); border-radius: 14px; color: var(--ft-text-muted); transition: all .15s; }
    .drop:hover, .drop.over, .drop:focus-within { border-color: var(--ft-primary); background: var(--ft-primary-soft); color: var(--ft-primary); }
    .drop mat-icon { font-size: 36px; width: 36px; height: 36px; }
    .visually-hidden { position: absolute; width: 1px; height: 1px; opacity: 0; }
    .summary { display: flex; gap: 8px; margin-bottom: 12px; mat-icon { font-size: 16px; width: 16px; height: 16px; } }
    .errors { max-height: 240px; overflow: auto; font-size: 13px; color: var(--ft-danger); padding-left: 18px; }
    code { font-size: 12.5px; }
  `,
})
export class ImportDialogComponent {
  private readonly api = inject(TransactionsApi);
  readonly ref = inject(MatDialogRef<ImportDialogComponent>);
  readonly file = signal<File | null>(null);
  readonly uploading = signal(false);
  readonly dragOver = signal(false);
  readonly result = signal<ImportResult | null>(null);

  onPick(e: Event): void {
    this.file.set((e.target as HTMLInputElement).files?.[0] ?? null);
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragOver.set(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) this.file.set(f);
  }

  downloadTemplate(): void {
    saveBlob(new Blob([TEMPLATE], { type: 'text/csv' }), 'transactions-template.csv');
  }

  upload(): void {
    const f = this.file();
    if (!f) return;
    this.uploading.set(true);
    this.api.importCsv(f).subscribe({
      next: (r) => { this.uploading.set(false); this.result.set(r); },
      error: () => this.uploading.set(false),
    });
  }
}
