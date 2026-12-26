import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { Router } from '@angular/router';
import { NotificationsApi } from '@app/core/api/finance-api';
import { AppNotification, NotificationType, PagedResult } from '@app/core/models/models';
import { EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonComponent } from '@app/shared/components/states.component';
import { AppDatePipe } from '@app/shared/pipes/app-date.pipe';

const ICONS: Record<NotificationType, { icon: string; color: string }> = {
  BudgetWarning: { icon: 'warning', color: 'var(--ft-warning)' },
  BudgetExceeded: { icon: 'error', color: 'var(--ft-danger)' },
  BillDue: { icon: 'event_upcoming', color: 'var(--ft-primary)' },
  RecurringCreated: { icon: 'event_repeat', color: 'var(--ft-success)' },
  System: { icon: 'campaign', color: 'var(--ft-text-muted)' },
};

@Component({
  selector: 'ft-notifications',
  standalone: true,
  imports: [MatButtonModule, MatButtonToggleModule, MatIconModule, MatPaginatorModule, PageHeaderComponent, SkeletonComponent, EmptyStateComponent, ErrorStateComponent, AppDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ft-page narrow">
      <ft-page-header title="Notifications" subtitle="Budget alerts, upcoming bills and automatic entries.">
        <mat-button-toggle-group [value]="unreadOnly()" (change)="unreadOnly.set($event.value); page = 1; load()" hideSingleSelectionIndicator aria-label="Filter">
          <mat-button-toggle [value]="false">All</mat-button-toggle>
          <mat-button-toggle [value]="true">Unread</mat-button-toggle>
        </mat-button-toggle-group>
        <button mat-stroked-button (click)="markAll()" [disabled]="!result()?.items?.length"><mat-icon>done_all</mat-icon>Mark all read</button>
      </ft-page-header>

      @if (failed() && !result()) {
        <div class="ft-card"><ft-error-state (retry)="load()" /></div>
      } @else if (loading() && !result()) {
        <div class="ft-card"><ft-skeleton [lines]="5" [height]="52" /></div>
      } @else if (!result()?.items?.length) {
        <div class="ft-card" [class.ft-refreshing]="loading()"><ft-empty-state icon="notifications_off" [title]="unreadOnly() ? 'You are all caught up' : 'No notifications yet'" message="We'll let you know when a budget gets close or a bill is due." /></div>
      } @else {
        <div [class.ft-refreshing]="loading()">
        <ul class="ft-card list" aria-label="Notifications">
          @for (n of result()!.items; track n.id) {
            <li [class.unread]="!n.isRead">
              <span class="ic" [style.color]="meta(n).color" aria-hidden="true"><mat-icon>{{ meta(n).icon }}</mat-icon></span>
              <button class="body" (click)="open(n)">
                <strong>{{ n.title }}</strong>
                <span class="ft-muted">{{ n.message }}</span>
                <span class="ft-muted time">{{ n.createdAt | appDate: true }}</span>
              </button>
              @if (!n.isRead) { <span class="dot" aria-label="Unread"></span> }
              <button mat-icon-button (click)="remove(n)" [attr.aria-label]="'Delete notification ' + n.title"><mat-icon>close</mat-icon></button>
            </li>
          }
        </ul>
        <mat-paginator [length]="result()!.totalCount" [pageIndex]="page - 1" [pageSize]="20" [hidePageSize]="true" (page)="onPage($event)" />
        </div>
      }
    </div>
  `,
  styles: `
    .narrow { max-width: 860px; }
    .list { list-style: none; margin: 0; padding: 4px 8px; }
    li { display: flex; align-items: flex-start; gap: 12px; padding: 12px 8px; border-bottom: 1px solid var(--ft-border); border-radius: 10px; }
    li:last-child { border-bottom: 0; }
    li.unread { background: var(--ft-primary-soft); }
    .ic { margin-top: 2px; }
    .body { flex: 1; display: flex; flex-direction: column; gap: 2px; text-align: left; background: none; border: 0; color: inherit; font: inherit; cursor: pointer; padding: 0; }
    .time { font-size: 12px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ft-primary); margin-top: 8px; }
    mat-paginator { background: transparent; }
  `,
})
export class NotificationsComponent implements OnInit {
  private readonly api = inject(NotificationsApi);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly result = signal<PagedResult<AppNotification> | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly unreadOnly = signal(false);
  page = 1;

  ngOnInit(): void { this.load(); }

  meta(n: AppNotification) { return ICONS[n.type] ?? ICONS.System; }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.list(this.unreadOnly(), this.page).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => { this.result.set(r); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); },
    });
  }

  onPage(e: PageEvent): void { this.page = e.pageIndex + 1; this.load(); }

  open(n: AppNotification): void {
    const go = () => n.link && this.router.navigateByUrl(n.link);
    if (n.isRead) { go(); return; }
    this.api.markRead(n.id).subscribe(() => { go(); this.load(); });
  }

  markAll(): void { this.api.markAllRead().subscribe(() => this.load()); }

  remove(n: AppNotification): void { this.api.delete(n.id).subscribe(() => this.load()); }
}
