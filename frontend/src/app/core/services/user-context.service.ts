import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { HttpParams } from '@angular/common/http';
import { UserLookup } from '../models/models';
import { AuthService } from './auth.service';

/**
 * Admin/Accountant can switch whose books they're working on. Every API service
 * appends ?userId=… from here so the choice applies app-wide.
 */
@Injectable({ providedIn: 'root' })
export class UserContextService {
  private readonly auth = inject(AuthService);
  readonly selected = signal<UserLookup | null>(null);
  readonly effectiveUserId = computed(() => (this.auth.canSeeAllData() ? this.selected()?.id ?? null : null));
  readonly isImpersonating = computed(() => !!this.effectiveUserId() && this.effectiveUserId() !== this.auth.user()?.id);

  constructor() {
    // Clear selected book context whenever the authenticated user changes or signs out.
    effect(() => {
      this.auth.user()?.id;
      this.selected.set(null);
    }, { allowSignalWrites: true });
  }

  select(user: UserLookup | null): void {
    this.selected.set(user);
  }

  apply(params: HttpParams = new HttpParams()): HttpParams {
    const id = this.effectiveUserId();
    return id ? params.set('userId', id) : params;
  }
}

/** Builds HttpParams skipping null/undefined/empty values. */
export function toParams(obj: object): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v !== null && v !== undefined && v !== '') p = p.set(k, String(v));
  }
  return p;
}
