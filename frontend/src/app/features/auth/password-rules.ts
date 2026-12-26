import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Mirrors the backend StrongPassword rule so users get instant feedback. */
export const strongPassword: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = (c.value as string) ?? '';
  if (!v) return null;
  const missing: string[] = [];
  if (v.length < 8) missing.push('8+ characters');
  if (!/[A-Z]/.test(v)) missing.push('an uppercase letter');
  if (!/[a-z]/.test(v)) missing.push('a lowercase letter');
  if (!/[0-9]/.test(v)) missing.push('a number');
  if (!/[^a-zA-Z0-9]/.test(v)) missing.push('a symbol');
  return missing.length ? { strongPassword: `Needs ${missing.join(', ')}` } : null;
};

export function passwordScore(v: string): number {
  let s = 0;
  if (v.length >= 8) s++;
  if (v.length >= 12) s++;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++;
  if (/[0-9]/.test(v)) s++;
  if (/[^a-zA-Z0-9]/.test(v)) s++;
  return s; // 0..5
}

export const matchField = (other: string): ValidatorFn => (c: AbstractControl) =>
  c.parent && c.value !== c.parent.get(other)?.value ? { mismatch: true } : null;
