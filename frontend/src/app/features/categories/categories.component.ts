import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CategoriesApi } from '@app/core/api/finance-api';
import { Category, TransactionType } from '@app/core/models/models';
import { AuthService } from '@app/core/services/auth.service';
import { ConfirmService } from '@app/core/services/confirm.service';
import { ToastService } from '@app/core/services/toast.service';
import { EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonComponent } from '@app/shared/components/states.component';
import { CategoryDialogComponent } from './category-dialog.component';

@Component({
  selector: 'ft-categories',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatTabsModule, MatTooltipModule, PageHeaderComponent, SkeletonComponent, EmptyStateComponent, ErrorStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ft-page">
      <ft-page-header title="Categories" subtitle="Organise income and expenses with icons, colours and sub-categories.">
        @if (auth.canWrite()) { <button mat-flat-button (click)="open()"><mat-icon>add</mat-icon>Add category</button> }
      </ft-page-header>

      <mat-tab-group [selectedIndex]="type() === 'Expense' ? 0 : 1" (selectedIndexChange)="type.set($event === 0 ? 'Expense' : 'Income')" animationDuration="0ms">
        <mat-tab label="Expense" /><mat-tab label="Income" />
      </mat-tab-group>

      <div class="body">
        @if (failed() && !loaded()) {
          <div class="ft-card"><ft-error-state (retry)="load()" /></div>
        } @else if (loading() && !loaded()) {
          <div class="ft-grid ft-grid--2">@for (i of [1,2,3,4]; track i) { <div class="ft-card"><ft-skeleton [lines]="3" /></div> }</div>
        } @else if (!visible().length) {
          <div class="ft-card" [class.ft-refreshing]="loading()"><ft-empty-state icon="category" [title]="'No ' + type().toLowerCase() + ' categories'"
            [actionText]="auth.canWrite() ? 'Add category' : undefined" (action)="open()" /></div>
        } @else {
          <div class="ft-grid ft-grid--2 ft-stagger" [class.ft-refreshing]="loading()">
            @for (c of visible(); track c.id) {
              <section class="ft-card cat">
                <div class="row">
                  <span class="ft-cat-icon" [style.background]="c.color + '22'" [style.color]="c.color"><mat-icon aria-hidden="true">{{ c.icon }}</mat-icon></span>
                  <strong class="name">{{ c.name }}</strong>
                  @if (auth.canWrite()) {
                    <button mat-icon-button (click)="open(undefined, c.id)" matTooltip="Add sub-category" [attr.aria-label]="'Add sub-category to ' + c.name"><mat-icon>add</mat-icon></button>
                    <button mat-icon-button (click)="open(c)" [attr.aria-label]="'Edit ' + c.name"><mat-icon>edit</mat-icon></button>
                    <button mat-icon-button (click)="remove(c)" [attr.aria-label]="'Delete ' + c.name"><mat-icon>delete</mat-icon></button>
                  }
                </div>
                @if (c.children.length) {
                  <ul class="subs">
                    @for (s of c.children; track s.id) {
                      <li>
                        <span class="dot" [style.background]="s.color"></span>{{ s.name }}
                        @if (auth.canWrite()) {
                          <span class="sub-actions">
                            <button mat-icon-button (click)="open(s)" [attr.aria-label]="'Edit ' + s.name"><mat-icon>edit</mat-icon></button>
                            <button mat-icon-button (click)="remove(s)" [attr.aria-label]="'Delete ' + s.name"><mat-icon>close</mat-icon></button>
                          </span>
                        }
                      </li>
                    }
                  </ul>
                }
              </section>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .body { margin-top: 16px; }
    .cat { padding: 14px 16px; }
    .row { display: flex; align-items: center; gap: 10px; }
    .name { flex: 1; }
    .subs { list-style: none; margin: 10px 0 0 46px; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
    .subs li { display: inline-flex; align-items: center; gap: 6px; padding: 2px 4px 2px 10px; border-radius: 999px; background: var(--ft-surface-2); font-size: 13px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; }
    .sub-actions { display: inline-flex; button { width: 28px; height: 28px; padding: 2px; --mdc-icon-button-state-layer-size: 28px; } mat-icon { font-size: 16px; width: 16px; height: 16px; } }
  `,
})
export class CategoriesComponent implements OnInit {
  private readonly api = inject(CategoriesApi);
  private readonly dialog = inject(MatDialog);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  readonly auth = inject(AuthService);

  readonly all = signal<Category[]>([]);
  readonly type = signal<TransactionType>('Expense');
  readonly loading = signal(true);
  readonly loaded = signal(false);
  readonly failed = signal(false);
  readonly visible = computed(() => this.all().filter((c) => c.type === this.type()));

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true);
    this.failed.set(false);
    this.api.tree().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (c) => { this.all.set(c); this.loaded.set(true); this.loading.set(false); },
      error: () => { this.loading.set(false); this.failed.set(true); },
    });
  }

  open(category?: Category, parentId?: string): void {
    this.dialog.open(CategoryDialogComponent, { width: '520px', data: { category, parents: this.all(), type: this.type(), parentId } })
      .afterClosed().subscribe((r) => r && this.load());
  }

  remove(c: Category): void {
    this.confirm.ask({ title: `Delete "${c.name}"?`, message: 'Categories in use by transactions cannot be deleted. Budgets on this category will also be removed.', confirmText: 'Delete', danger: true })
      .subscribe((ok) => ok && this.api.delete(c.id).subscribe(() => { this.toast.success('Category deleted'); this.load(); }));
  }
}
