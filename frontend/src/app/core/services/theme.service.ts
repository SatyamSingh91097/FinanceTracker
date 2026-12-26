import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { ThemePreference } from '../models/models';

const KEY = 'ft.theme';
const OVERRIDE_KEY = 'ft.theme.override';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  private readonly media = window.matchMedia('(prefers-color-scheme: dark)');
  private readonly systemDark = signal(this.media.matches);

  readonly preference = signal<ThemePreference>((localStorage.getItem(KEY) as ThemePreference) || 'System');
  readonly isDark = computed(() => this.preference() === 'Dark' || (this.preference() === 'System' && this.systemDark()));

  constructor() {
    this.media.addEventListener('change', (e) => this.systemDark.set(e.matches));
    effect(() => {
      this.doc.documentElement.classList.toggle('dark', this.isDark());
      localStorage.setItem(KEY, this.preference());
    });
  }

  /** True when the user has an active theme choice stored in this browser (Light/Dark or explicit System). */
  hasLocalChoice(): boolean {
    const saved = localStorage.getItem(KEY);
    return saved === 'Dark' || saved === 'Light' || localStorage.getItem(OVERRIDE_KEY) === '1';
  }

  set(pref: ThemePreference, explicit = false): void {
    if (explicit) localStorage.setItem(OVERRIDE_KEY, '1');
    else if (pref === 'System') localStorage.removeItem(OVERRIDE_KEY);
    this.preference.set(pref);
  }

  toggle(): void {
    this.set(this.isDark() ? 'Light' : 'Dark', true);
  }
}
