import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIconRegistry } from '@angular/material/icon';
import { RouterOutlet } from '@angular/router';
import { ThemeService } from './core/services/theme.service';

@Component({
  selector: 'ft-root',
  standalone: true,
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<router-outlet />`,
})
export class AppComponent {
  constructor() {
    // Material Symbols (Rounded) for every <mat-icon>; category icons use the same names.
    inject(MatIconRegistry).setDefaultFontSetClass('material-symbols-rounded');
    inject(ThemeService); // instantiate early so the theme effect runs on boot
  }
}
