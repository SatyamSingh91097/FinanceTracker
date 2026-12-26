import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { AdminApi } from '@app/core/api/admin-api';
import { AuditLog, PagedResult } from '@app/core/models/models';
import { EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonComponent } from '@app/shared/components/states.component';
import { AppDatePipe } from '@app/shared/pipes/app-date.pipe';

@Component({
  selector: 'ft-audit-logs',
  standalone: true,
  imports: [ReactiveFormsModule, MatExpansionModule, MatFormFieldModule, MatSelectModule, MatPaginatorModule, MatButtonModule, MatIconModule,
    PageHeaderComponent, SkeletonComponent, EmptyStateComponent, ErrorStateComponent, AppDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ft-page">
      <ft-page-header title="Audit logs" subtitle="Who changed what, and when. Passwords are never logged." />
      <form class="ft-toolbar" [formGroup]="filters">
        <mat-form-field><mat-label>Entity</mat-label>
          <mat-select formControlName="entityName"><mat-option value="">All</mat-option>@for (e of entities; track e) { <mat-option [value]="e">{{ e }}</mat-option> }</mat-select>
        </mat-form-field>
        <mat-form-field><mat-label>Action</mat-label>
          <mat-select formControlName="action"><mat-option value="">All</mat-option>@for (a of actions; track a) { <mat-option [value]="a">{{ a }}</mat-option> }</mat-select>
        </mat-form-field>
      </form>

      @if (failed()) {
        <div class="ft-card"><ft-error-state (retry)="load()" /></div>
      } @else if (loading() && !result()) {
        <div class="ft-card"><ft-skeleton [lines]="8" [height]="36" /></div>
      } @else if (!result()?.items?.length) {
        <div class="ft-card"><ft-empty-state icon="history" title="No audit entries" /></div>
      } @else {
        <div [class.ft-refreshing]="loading()">
        <mat-accordion displayMode="flat" multi>
          @for (l of result()!.items; track l.id) {
            <mat-expansion-panel>
              <mat-expansion-panel-header>
                <mat-panel-title>
                  <span class="ft-chip" [class.ft-chip--success]="l.action === 'Added'" [class.ft-chip--warning]="l.action === 'Modified'" [class.ft-chip--danger]="l.action === 'Deleted'" [class.ft-chip--primary]="l.action === 'Login'">{{ l.action }}</span>
                  <strong class="ent">{{ l.entityName }}</strong>
                </mat-panel-title>
                <mat-panel-description>{{ l.userEmail ?? 'system' }} · {{ l.timestamp | appDate: true }}</mat-panel-description>
              </mat-expansion-panel-header>
              <dl class="meta"><dt>Entity id</dt><dd>{{ l.entityId ?? '—' }}</dd><dt>IP</dt><dd>{{ l.ipAddress ?? '—' }}</dd></dl>
              <div class="diff">
                @if (l.oldValues) { <div><h4>Before</h4><pre>{{ pretty(l.oldValues) }}</pre></div> }
                @if (l.newValues) { <div><h4>After</h4><pre>{{ pretty(l.newValues) }}</pre></div> }
              </div>
            </mat-expansion-panel>
          }
        </mat-accordion>
        <mat-paginator [length]="result()!.totalCount" [pageIndex]="page - 1" [pageSize]="25" [hidePageSize]="true" (page)="onPage($event)" />
        </div>
      }
    </div>
  `,
  styles: `
    .ent { margin-left: 10px; }
    .meta { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; font-size: 13px; margin: 0 0 12px; dt { color: var(--ft-text-muted); } dd { margin: 0; font-family: monospace; } }
    .diff { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
    h4 { margin: 0 0 6px; font-size: 13px; }
    pre { margin: 0; padding: 10px; border-radius: 8px; background: var(--ft-surface-2); font-size: 12px; overflow: auto; max-height: 260px; }
    mat-paginator { background: transparent; }
  `,
})
export class AuditLogsComponent implements OnInit {
  private readonly api = inject(AdminApi);
  private readonly destroyRef = inject(DestroyRef);
  readonly entities = ['User', 'Account', 'Category', 'Transaction', 'Budget', 'RecurringTransaction', 'Attachment', 'DashboardShare', 'UserSettings'];
  readonly actions = ['Added', 'Modified', 'Deleted', 'Login'];
  readonly result = signal<PagedResult<AuditLog> | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  page = 1;
  readonly filters = inject(NonNullableFormBuilder).group({ entityName: [''], action: [''] });

  ngOnInit(): void {
    this.filters.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => { this.page = 1; this.load(); });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    const f = this.filters.getRawValue();
    this.api.auditLogs({ page: this.page, pageSize: 25, entityName: f.entityName || null, action: f.action || null })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (r) => { this.result.set(r); this.loading.set(false); },
        error: () => { this.loading.set(false); this.failed.set(true); },
      });
  }

  onPage(e: PageEvent): void { this.page = e.pageIndex + 1; this.load(); }

  pretty(json: string): string {
    try { return JSON.stringify(JSON.parse(json), null, 2); } catch { return json; }
  }
}
