import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

const STYLES = `
  .wrap { min-height: 70vh; display: grid; place-content: center; text-align: center; gap: 12px; padding: 24px; }
  .code { font-size: 72px; font-weight: 800; letter-spacing: -0.04em; color: var(--ft-primary); line-height: 1; }
  p { color: var(--ft-text-muted); max-width: 420px; margin: 0 auto 8px; }
`;

@Component({
  selector: 'ft-not-found',
  standalone: true,
  imports: [RouterLink, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wrap"><div class="code">404</div><h1>Page not found</h1><p>The page you're looking for doesn't exist or was moved.</p>
    <div><a mat-flat-button routerLink="/dashboard"><mat-icon>home</mat-icon>Back to dashboard</a></div></div>`,
  styles: STYLES,
})
export class NotFoundComponent {}

@Component({
  selector: 'ft-forbidden',
  standalone: true,
  imports: [RouterLink, MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="wrap"><div class="code">403</div><h1>Access denied</h1><p>Your role doesn't include this area. Ask an Admin if you need access.</p>
    <div><a mat-flat-button routerLink="/dashboard"><mat-icon>home</mat-icon>Back to dashboard</a></div></div>`,
  styles: STYLES,
})
export class ForbiddenComponent {}
