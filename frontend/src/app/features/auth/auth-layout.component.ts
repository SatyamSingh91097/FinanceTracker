import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterOutlet } from '@angular/router';
import { ThemeService } from '@app/core/services/theme.service';
import { Tilt3dDirective } from '@app/shared/directives/tilt-3d.directive';

@Component({
  selector: 'ft-auth-layout',
  standalone: true,
  imports: [RouterOutlet, MatIconModule, MatButtonModule, Tilt3dDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <aside class="hero" aria-hidden="true">
        <div class="grid-bg"></div>
        <div class="orb orb--1"></div>
        <div class="orb orb--2"></div>

        <div class="brand">
          <span class="logo"><mat-icon>monitoring</mat-icon></span>
          <div>
            <div class="brand-name">Finance Tracker</div>
            <div class="brand-sub">Personal &amp; Business Ledger</div>
          </div>
        </div>

        <div class="pitch">
          <span class="eyebrow">Executive Financial Clarity</span>
          <h2>Every rupee, accounted for.</h2>
          <p>Track accounts, cashflow, budgets, recurring bills, and audit-ready reports in one refined workspace.</p>

          <div class="stage-3d">
            <div class="preview-card" ftTilt3d [maxTilt]="8" [liftScale]="1.02">
              <div class="pc-chip-3d"><mat-icon>auto_graph</mat-icon> Live Ledger</div>
              <div class="pc-row ft-3d-pop">
                <div>
                  <span class="pc-label">Monthly Net Flow</span>
                  <strong class="pc-val">+₹ 31,416</strong>
                </div>
                <span class="pc-pill">+18.4%</span>
              </div>
              <div class="pc-bars ft-3d-pop">
                <span style="--h: 45%; --d: 0ms"></span>
                <span style="--h: 62%; --d: 80ms"></span>
                <span style="--h: 54%; --d: 160ms"></span>
                <span style="--h: 78%; --d: 240ms"></span>
                <span style="--h: 68%; --d: 320ms"></span>
                <span class="active" style="--h: 94%; --d: 400ms"></span>
              </div>
            </div>
          </div>

          <ul>
            <li><mat-icon>donut_large</mat-icon><span>Smart budgets that warn before you overspend</span></li>
            <li><mat-icon>event_repeat</mat-icon><span>Automated recurring schedules &amp; bill reminders</span></li>
            <li><mat-icon>picture_as_pdf</mat-icon><span>One-click PDF &amp; Excel executive reports</span></li>
          </ul>
        </div>

        <div class="hero-foot">Role-based access · Audit trails · Multi-currency ready</div>
      </aside>

      <main class="panel">
        <button mat-icon-button class="theme" (click)="theme.toggle()" [attr.aria-label]="theme.isDark() ? 'Switch to light mode' : 'Switch to dark mode'">
          <mat-icon>{{ theme.isDark() ? 'light_mode' : 'dark_mode' }}</mat-icon>
        </button>
        <div class="card ft-card" ftTilt3d [maxTilt]="2.5" [liftScale]="1.004"><router-outlet /></div>
      </main>
    </div>
  `,
  styles: `
    .wrap { min-height: 100vh; display: grid; grid-template-columns: 1.08fr 1fr; }
    .hero {
      position: relative;
      overflow: hidden;
      padding: 44px 52px;
      color: #fff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      background: radial-gradient(1100px 620px at 0% 0%, #4f46e5 0%, #312e81 45%, #090d1f 100%);
    }
    .grid-bg {
      position: absolute; inset: 0; pointer-events: none; opacity: .16;
      background-image: linear-gradient(to right, rgba(255,255,255,.15) 1px, transparent 1px),
                        linear-gradient(to bottom, rgba(255,255,255,.15) 1px, transparent 1px);
      background-size: 44px 44px;
      mask-image: radial-gradient(ellipse at 30% 30%, black 20%, transparent 75%);
    }
    .orb {
      position: absolute; border-radius: 50%; pointer-events: none; filter: blur(8px);
      animation: float-orb 12s ease-in-out infinite alternate;
    }
    .orb--1 { width: 460px; height: 460px; right: -140px; bottom: -170px; background: radial-gradient(circle, rgba(56,189,248,.42), transparent 65%); }
    .orb--2 { width: 320px; height: 320px; left: -120px; top: 35%; background: radial-gradient(circle, rgba(167,139,250,.28), transparent 65%); animation-delay: -5s; }
    @keyframes float-orb {
      from { transform: translate3d(0, 0, 0) scale(1); }
      to { transform: translate3d(-18px, -22px, 0) scale(1.06); }
    }

    .brand { display: flex; align-items: center; gap: 12px; position: relative; z-index: 1; }
    .brand-name { font-family: 'Plus Jakarta Sans', Inter, sans-serif; font-weight: 800; font-size: 18px; letter-spacing: -0.02em; }
    .brand-sub { font-size: 11px; text-transform: uppercase; letter-spacing: .1em; opacity: .7; margin-top: 2px; }
    .logo {
      width: 42px; height: 42px; border-radius: 13px; display: grid; place-items: center;
      background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.22);
    }
    .pitch { position: relative; z-index: 1; max-width: 460px; margin: 24px 0; }
    .eyebrow {
      display: inline-block; padding: 4px 12px; border-radius: 999px; font-size: 11.5px; font-weight: 600;
      letter-spacing: .06em; text-transform: uppercase; background: rgba(255,255,255,.12);
      border: 1px solid rgba(255,255,255,.18); margin-bottom: 16px;
    }
    h2 { font-size: 42px; line-height: 1.08; font-weight: 800; letter-spacing: -0.035em; }
    p { opacity: .82; font-size: 15.5px; line-height: 1.6; margin: 14px 0 0; }

    .stage-3d { perspective: 1100px; margin: 26px 0 24px; }
    .preview-card {
      position: relative;
      padding: 18px 20px; border-radius: 18px;
      background: linear-gradient(135deg, rgba(255,255,255,.13), rgba(255,255,255,.05));
      border: 1px solid rgba(255,255,255,.22);
      box-shadow: 0 28px 50px -18px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.24);
      animation: card-hover-float 6s ease-in-out infinite;
    }
    @keyframes card-hover-float {
      0%, 100% { translate: 0 0; }
      50% { translate: 0 -6px; }
    }
    .pc-chip-3d {
      display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px;
      font-size: 11px; font-weight: 600; background: rgba(14,165,233,.25); border: 1px solid rgba(56,189,248,.4);
      margin-bottom: 10px; transform: translateZ(24px);
      mat-icon { font-size: 14px; width: 14px; height: 14px; }
    }
    .pc-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
    .pc-label { display: block; font-size: 11.5px; opacity: .75; }
    .pc-val { font-family: 'Plus Jakarta Sans', Inter, sans-serif; font-size: 24px; font-weight: 800; letter-spacing: -0.02em; }
    .pc-pill { padding: 3px 9px; border-radius: 999px; font-size: 12px; font-weight: 700; background: rgba(52,211,153,.22); color: #6ee7b7; }
    .pc-bars { display: flex; align-items: flex-end; gap: 8px; height: 50px; }
    .pc-bars span {
      flex: 1; height: var(--h); border-radius: 6px 6px 2px 2px; background: rgba(255,255,255,.24);
      transform-origin: bottom; animation: bar-grow .8s var(--ft-ease) var(--d) backwards;
    }
    .pc-bars span.active { background: linear-gradient(180deg, #38bdf8, #818cf8); box-shadow: 0 0 18px rgba(56,189,248,.45); }
    @keyframes bar-grow { from { transform: scaleY(.15); opacity: .3; } to { transform: scaleY(1); opacity: 1; } }

    ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 11px; font-size: 14px; }
    li { display: flex; align-items: center; gap: 12px; font-weight: 500; opacity: .92; }
    li mat-icon { background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.16); border-radius: 10px; padding: 6px; width: 34px; height: 34px; font-size: 20px; box-sizing: border-box; }
    .hero-foot { position: relative; z-index: 1; font-size: 12px; opacity: .65; letter-spacing: .03em; }

    .panel { position: relative; display: grid; place-items: center; padding: 36px 24px; background: var(--ft-bg); background-image: var(--ft-bg-glow); }
    .theme { position: absolute; top: 18px; right: 18px; transition: transform .3s var(--ft-ease); }
    .theme:hover { transform: rotate(18deg) scale(1.06); }
    .card { width: 100%; max-width: 440px; padding: 32px; border-radius: 22px; box-shadow: var(--ft-shadow); }
    @media (max-width: 959px) { .wrap { grid-template-columns: 1fr; } .hero { display: none; } .card { padding: 24px; } }
  `,
})
export class AuthLayoutComponent {
  readonly theme = inject(ThemeService);
}
