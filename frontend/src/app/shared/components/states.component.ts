import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

/** Page title + subtitle + right-aligned actions slot. */
@Component({
  selector: 'ft-page-header',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="ph">
      <div>
        <h1>{{ title() }}</h1>
        @if (subtitle()) { <p class="ft-muted">{{ subtitle() }}</p> }
      </div>
      <div class="actions"><ng-content /></div>
    </header>
  `,
  styles: `
    .ph {
      display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end; justify-content: space-between;
      margin-bottom: 24px; padding-bottom: 18px; border-bottom: 1px solid var(--ft-border);
    }
    h1 { font-size: 28px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.15; }
    p { margin: 5px 0 0; font-size: 14px; }
    .actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
  `,
})
export class PageHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
}

@Component({
  selector: 'ft-empty-state',
  standalone: true,
  imports: [MatIconModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state" role="status">
      <div class="icon"><mat-icon aria-hidden="true">{{ icon() }}</mat-icon></div>
      <h3>{{ title() }}</h3>
      @if (message()) { <p class="ft-muted">{{ message() }}</p> }
      @if (actionText()) {
        <button mat-flat-button (click)="action.emit()"><mat-icon>add</mat-icon>{{ actionText() }}</button>
      }
    </div>
  `,
  styleUrl: './states.scss',
})
export class EmptyStateComponent {
  readonly icon = input('inbox');
  readonly title = input.required<string>();
  readonly message = input<string>();
  readonly actionText = input<string>();
  readonly action = output<void>();
}

@Component({
  selector: 'ft-error-state',
  standalone: true,
  imports: [MatIconModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="state state--error" role="alert">
      <div class="icon"><mat-icon aria-hidden="true">cloud_off</mat-icon></div>
      <h3>{{ title() }}</h3>
      <p class="ft-muted">{{ message() }}</p>
      <button mat-stroked-button (click)="retry.emit()"><mat-icon>refresh</mat-icon>Try again</button>
    </div>
  `,
  styleUrl: './states.scss',
})
export class ErrorStateComponent {
  readonly title = input("Couldn't load this page");
  readonly message = input('Check your connection and try again.');
  readonly retry = output<void>();
}

/** Shimmering placeholder. Use `lines` for text blocks or `height` for charts/cards. */
@Component({
  selector: 'ft-skeleton',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div aria-hidden="true" class="sk-wrap">
      @for (l of rows(); track $index) {
        <div class="sk" [style.height.px]="height()" [style.width]="$last && rows().length > 1 ? '60%' : '100%'"></div>
      }
    </div>
    <span class="sr-only">Loading…</span>
  `,
  styles: `
    .sk-wrap { display: grid; gap: 10px; }
    .sk { border-radius: 8px; background: linear-gradient(90deg, var(--ft-skeleton) 25%, var(--ft-surface-2) 50%, var(--ft-skeleton) 75%);
          background-size: 200% 100%; animation: sh 1.3s infinite linear; }
    @keyframes sh { from { background-position: 200% 0; } to { background-position: -200% 0; } }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  `,
})
export class SkeletonComponent {
  readonly lines = input(1);
  readonly height = input(16);
  rows(): number[] {
    return Array.from({ length: this.lines() });
  }
}
