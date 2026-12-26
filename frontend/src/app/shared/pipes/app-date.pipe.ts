import { formatDate } from '@angular/common';
import { inject, Pipe, PipeTransform } from '@angular/core';
import { PreferencesService } from '@app/core/services/preferences.service';
import { fromIsoDate } from '@app/core/utils';

/** Formats an ISO date (yyyy-MM-dd) or timestamp using the user's preferred date format. */
@Pipe({ name: 'appDate', standalone: true, pure: false })
export class AppDatePipe implements PipeTransform {
  private readonly prefs = inject(PreferencesService);

  transform(value: string | null | undefined, withTime = false): string {
    if (!value) return '—';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? fromIsoDate(value) : new Date(value);
    const fmt = this.prefs.settings().dateFormat + (withTime ? ' HH:mm' : '');
    return formatDate(date, fmt, 'en-US');
  }
}
