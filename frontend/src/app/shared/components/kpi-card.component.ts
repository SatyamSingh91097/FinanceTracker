import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Tilt3dDirective } from '@app/shared/directives/tilt-3d.directive';

@Component({
  selector: 'ft-kpi-card',
  standalone: true,
  imports: [MatIconModule, Tilt3dDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="ft-card ft-card--hover kpi" ftTilt3d [maxTilt]="5" [liftScale]="1.015" [style.--kpi-accent]="color()" [attr.aria-label]="label() + ': ' + value()">
      <div class="top">
        <span class="label">{{ label() }}</span>
        <span class="icon ft-3d-pop" [style.background]="tint()" [style.color]="color()"><mat-icon aria-hidden="true">{{ icon() }}</mat-icon></span>
      </div>
      <div class="value ft-3d-pop">{{ value() }}</div>
      @if (change() !== null) {
        <div class="meta">
          <span class="badge" [class.good]="isGood()" [class.bad]="!isGood()">
            <mat-icon aria-hidden="true">{{ (change() ?? 0) >= 0 ? 'trending_up' : 'trending_down' }}</mat-icon>
            {{ (change() ?? 0) >= 0 ? '+' : '' }}{{ change() }}%
          </span>
          <span class="ft-muted vs">vs previous period</span>
        </div>
      } @else if (hint()) {
        <div class="meta ft-muted">{{ hint() }}</div>
      }
    </article>
  `,
  styles: `
    .kpi {
      position: relative;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      gap: 10px;
      background: radial-gradient(240px 140px at 105% -15%, color-mix(in srgb, var(--kpi-accent) 12%, transparent), transparent 70%),
                  var(--ft-surface);
    }
    .kpi::after {
      content: '';
      position: absolute;
      inset: 0 0 auto 0;
      height: 2px;
      background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--kpi-accent) 55%, transparent), transparent);
      opacity: .75;
    }
    .top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .label { font-size: 12.5px; font-weight: 600; color: var(--ft-text-muted); letter-spacing: .01em; }
    .icon {
      width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center;
      border: 1px solid color-mix(in srgb, var(--kpi-accent) 18%, transparent);
    }
    .value {
      font-family: 'Plus Jakarta Sans', Inter, system-ui, sans-serif;
      font-size: 28px;
      font-weight: 800;
      letter-spacing: -0.03em;
      line-height: 1.15;
      font-variant-numeric: tabular-nums;
    }
    .meta { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 500; flex-wrap: wrap; }
    .badge {
      display: inline-flex; align-items: center; gap: 3px;
      padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600;
    }
    .badge mat-icon { font-size: 15px; width: 15px; height: 15px; }
    .good { background: var(--ft-success-soft); color: var(--ft-success); }
    .bad { background: var(--ft-danger-soft); color: var(--ft-danger); }
    .vs { font-size: 12px; }
  `,
})
export class KpiCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string>();
  readonly icon = input('insights');
  readonly color = input('var(--ft-primary)');
  readonly change = input<number | null>(null);
  /** For expenses, a decrease is good. */
  readonly higherIsBetter = input(true);
  readonly hint = input<string>();
  readonly tint = computed(() => `color-mix(in srgb, ${this.color()} 13%, transparent)`);
  readonly isGood = computed(() => ((this.change() ?? 0) >= 0) === this.higherIsBetter());
}
