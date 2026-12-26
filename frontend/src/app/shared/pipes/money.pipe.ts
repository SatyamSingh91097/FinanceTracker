import { inject, Pipe, PipeTransform } from '@angular/core';
import { PreferencesService } from '@app/core/services/preferences.service';

/**
 * Formats amounts in the user's currency and locale (e.g. ₹1,23,456.00 for en-IN).
 * Impure so it reacts when the user changes currency in Settings; Intl formatters are cached.
 */
@Pipe({ name: 'money', standalone: true, pure: false })
export class MoneyPipe implements PipeTransform {
  private readonly prefs = inject(PreferencesService);
  private static cache = new Map<string, Intl.NumberFormat>();

  transform(value: number | null | undefined, currency?: string, compact = false): string {
    if (value === null || value === undefined) return '—';
    const s = this.prefs.settings();
    const cur = currency ?? s.currency;
    const key = `${s.locale}|${cur}|${compact}`;
    let fmt = MoneyPipe.cache.get(key);
    if (!fmt) {
      fmt = new Intl.NumberFormat(s.locale, {
        style: 'currency', currency: cur,
        notation: compact ? 'compact' : 'standard',
        maximumFractionDigits: compact ? 1 : 2,
      });
      MoneyPipe.cache.set(key, fmt);
    }
    return fmt.format(value);
  }
}
