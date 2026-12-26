import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { DashboardApi } from '@app/core/api/finance-api';
import { Share, ThemePreference } from '@app/core/models/models';
import { serverFieldErrors } from '@app/core/interceptors/error.interceptor';
import { AuthService } from '@app/core/services/auth.service';
import { ConfirmService } from '@app/core/services/confirm.service';
import { PreferencesService } from '@app/core/services/preferences.service';
import { ThemeService } from '@app/core/services/theme.service';
import { ToastService } from '@app/core/services/toast.service';
import { matchField, strongPassword } from '../auth/password-rules';
import { PageHeaderComponent } from '@app/shared/components/states.component';
import { AppDatePipe } from '@app/shared/pipes/app-date.pipe';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY'];
const LOCALES = [{ v: 'en-IN', l: 'English (India) — 1,23,456.00' }, { v: 'en-US', l: 'English (US) — 123,456.00' }, { v: 'en-GB', l: 'English (UK)' }, { v: 'de-DE', l: 'Deutsch — 123.456,00' }];

@Component({
  selector: 'ft-settings',
  standalone: true,
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatButtonToggleModule, MatSlideToggleModule, MatIconModule, PageHeaderComponent, AppDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ft-page narrow">
      <ft-page-header title="Settings" subtitle="Your profile, preferences and security." />

      <section class="ft-card block" aria-labelledby="h-profile">
        <h2 id="h-profile">Profile</h2>
        <form [formGroup]="profile" (ngSubmit)="saveProfile()" class="row">
          <mat-form-field class="grow"><mat-label>Full name</mat-label><input matInput formControlName="fullName" maxlength="100" /></mat-form-field>
          <mat-form-field class="grow"><mat-label>Email</mat-label><input matInput [value]="auth.user()?.email ?? ''" disabled /></mat-form-field>
          <button mat-flat-button type="submit" [disabled]="profile.invalid || profile.pristine">Save</button>
        </form>
        <p class="ft-muted small">Role: <span class="ft-chip ft-chip--primary">{{ auth.role() }}</span></p>
      </section>

      <section class="ft-card block" aria-labelledby="h-prefs">
        <h2 id="h-prefs">Preferences</h2>
        <form [formGroup]="prefsForm" (ngSubmit)="savePrefs()">
          <label class="lbl" id="theme-lbl">Theme</label>
          <mat-button-toggle-group formControlName="theme" aria-labelledby="theme-lbl" (change)="onThemeChange($event.value)" hideSingleSelectionIndicator>
            <mat-button-toggle value="Light"><mat-icon>light_mode</mat-icon> Light</mat-button-toggle>
            <mat-button-toggle value="Dark"><mat-icon>dark_mode</mat-icon> Dark</mat-button-toggle>
            <mat-button-toggle value="System"><mat-icon>contrast</mat-icon> System</mat-button-toggle>
          </mat-button-toggle-group>
          <div class="ft-form-row top">
            <mat-form-field><mat-label>Currency</mat-label>
              <mat-select formControlName="currency">@for (c of currencies; track c) { <mat-option [value]="c">{{ c }}</mat-option> }</mat-select>
              <mat-hint>Display only — amounts are not converted.</mat-hint>
            </mat-form-field>
            <mat-form-field><mat-label>Number format</mat-label>
              <mat-select formControlName="locale">@for (l of locales; track l.v) { <mat-option [value]="l.v">{{ l.l }}</mat-option> }</mat-select>
            </mat-form-field>
            <mat-form-field><mat-label>Date format</mat-label>
              <mat-select formControlName="dateFormat">@for (f of dateFormats; track f) { <mat-option [value]="f">{{ f }}</mat-option> }</mat-select>
            </mat-form-field>
            <mat-form-field><mat-label>Default budget alert (%)</mat-label>
              <input matInput type="number" min="1" max="100" formControlName="defaultBudgetAlertPercent" />
            </mat-form-field>
          </div>
          <mat-slide-toggle formControlName="emailNotifications">Email me budget alerts and bill reminders</mat-slide-toggle>
          <div class="actions"><button mat-flat-button type="submit" [disabled]="prefsForm.invalid || savingPrefs()">Save preferences</button></div>
        </form>
      </section>

      <section class="ft-card block" aria-labelledby="h-pw">
        <h2 id="h-pw">Change password</h2>
        <form [formGroup]="pw" (ngSubmit)="changePassword()">
          <mat-form-field class="full-width"><mat-label>Current password</mat-label>
            <input matInput type="password" formControlName="currentPassword" autocomplete="current-password" />
            @if (pw.controls.currentPassword.hasError('server')) { <mat-error>{{ pw.controls.currentPassword.getError('server') }}</mat-error> }
          </mat-form-field>
          <div class="ft-form-row">
            <mat-form-field><mat-label>New password</mat-label>
              <input matInput type="password" formControlName="newPassword" autocomplete="new-password" />
              @if (pw.controls.newPassword.hasError('strongPassword')) { <mat-error>{{ pw.controls.newPassword.getError('strongPassword') }}</mat-error> }
            </mat-form-field>
            <mat-form-field><mat-label>Confirm new password</mat-label>
              <input matInput type="password" formControlName="confirm" autocomplete="new-password" />
              @if (pw.controls.confirm.hasError('mismatch')) { <mat-error>Passwords don't match</mat-error> }
            </mat-form-field>
          </div>
          <p class="ft-muted small">Changing your password signs you out on other devices.</p>
          <div class="actions"><button mat-flat-button type="submit">Update password</button></div>
        </form>
      </section>

      @if (auth.canWrite()) {
        <section class="ft-card block" aria-labelledby="h-share">
          <h2 id="h-share">Share my dashboard</h2>
          <p class="ft-muted small">Give a Viewer (accountant, partner, family) read-only access to your dashboard. They can't see or change individual records.</p>
          <form [formGroup]="share" (ngSubmit)="addShare()" class="row">
            <mat-form-field class="grow"><mat-label>Their email</mat-label><input matInput type="email" formControlName="email" /></mat-form-field>
            <button mat-flat-button type="submit" [disabled]="share.invalid"><mat-icon>person_add</mat-icon>Share</button>
          </form>
          @for (s of shares(); track s.id) {
            <div class="share">
              <mat-icon aria-hidden="true">visibility</mat-icon>
              <div class="grow"><strong>{{ s.fullName }}</strong> <span class="ft-muted">· {{ s.email }} · since {{ s.createdAt | appDate }}</span></div>
              <button mat-button (click)="removeShare(s)">Revoke</button>
            </div>
          } @empty { <p class="ft-muted small">Not shared with anyone.</p> }
        </section>
      }
    </div>
  `,
  styles: `
    .narrow { max-width: 860px; }
    .block { margin-bottom: 18px; }
    h2 { font-size: 17px; font-weight: 700; margin-bottom: 16px; }
    form { display: flex; flex-direction: column; gap: 14px; }
    form.row { flex-direction: row; flex-wrap: wrap; gap: 12px; align-items: center; }
    .grow { flex: 1 1 220px; }
    .lbl { display: block; font-size: 13px; font-weight: 500; color: var(--ft-text-muted); margin-bottom: -4px; }
    .actions { display: flex; justify-content: flex-end; margin-top: 4px; }
    .small { font-size: 13px; margin: 4px 0 0; }
    .share { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-top: 1px solid var(--ft-border); }
  `,
})
export class SettingsComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);
  private readonly prefs = inject(PreferencesService);
  private readonly dashboardApi = inject(DashboardApi);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly currencies = CURRENCIES;
  readonly locales = LOCALES;
  readonly dateFormats = ['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd', 'dd MMM yyyy'];
  readonly savingPrefs = signal(false);
  readonly shares = signal<Share[]>([]);

  readonly profile = this.fb.group({ fullName: [this.auth.user()?.fullName ?? '', [Validators.required, Validators.maxLength(100)]] });
  readonly prefsForm = this.fb.group({
    theme: ['System' as ThemePreference],
    currency: ['INR'],
    locale: ['en-IN'],
    dateFormat: ['dd/MM/yyyy'],
    emailNotifications: [true],
    defaultBudgetAlertPercent: [80, [Validators.required, Validators.min(1), Validators.max(100)]],
  });
  readonly pw = this.fb.group({
    currentPassword: ['', Validators.required],
    newPassword: ['', [Validators.required, strongPassword]],
    confirm: ['', [Validators.required, matchField('newPassword')]],
  });
  readonly share = this.fb.group({ email: ['', [Validators.required, Validators.email]] });

  ngOnInit(): void {
    this.prefs.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((s) => this.prefsForm.reset({ ...s, theme: this.theme.preference() }));
    if (this.auth.canWrite()) this.dashboardApi.myShares().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((s) => this.shares.set(s));
  }

  onThemeChange(pref: ThemePreference): void {
    this.theme.set(pref, true);
    this.prefs.setTheme(pref);
  }

  saveProfile(): void {
    this.prefs.updateProfile(this.profile.getRawValue().fullName).subscribe((u) => {
      this.auth.patchUser(u);
      this.profile.markAsPristine();
      this.toast.success('Profile updated');
    });
  }

  savePrefs(): void {
    this.savingPrefs.set(true);
    const v = this.prefsForm.getRawValue();
    this.prefs.save({ ...v, defaultBudgetAlertPercent: Number(v.defaultBudgetAlertPercent) }).subscribe({
      next: () => { this.savingPrefs.set(false); this.toast.success('Preferences saved'); },
      error: () => this.savingPrefs.set(false),
    });
  }

  changePassword(): void {
    this.pw.controls.confirm.updateValueAndValidity();
    if (this.pw.invalid) { this.pw.markAllAsTouched(); return; }
    const { currentPassword, newPassword } = this.pw.getRawValue();
    this.prefs.changePassword(currentPassword, newPassword).subscribe({
      next: () => { this.pw.reset(); this.toast.success('Password changed'); },
      error: (err: HttpErrorResponse) => {
        for (const [k, msg] of Object.entries(serverFieldErrors(err))) this.pw.get(k)?.setErrors({ server: msg });
      },
    });
  }

  addShare(): void {
    this.dashboardApi.share(this.share.getRawValue().email).subscribe((s) => {
      this.shares.update((list) => [...list, s]);
      this.share.reset();
      this.toast.success(`Shared with ${s.fullName}`);
    });
  }

  removeShare(s: Share): void {
    this.confirm.ask({ title: 'Revoke access?', message: `${s.fullName} will no longer see your dashboard.`, confirmText: 'Revoke', danger: true })
      .subscribe((ok) => ok && this.dashboardApi.unshare(s.id).subscribe(() => this.shares.update((l) => l.filter((x) => x.id !== s.id))));
  }
}
