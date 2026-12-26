import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@app/core/services/auth.service';
import { ToastService } from '@app/core/services/toast.service';
import { describeHttpError } from '@app/core/interceptors/error.interceptor';
import { matchField, strongPassword } from './password-rules';

@Component({
  selector: 'ft-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Set a new password</h1>
    <p class="sub">For {{ email() || 'your account' }}</p>

    @if (!email() || !token()) {
      <div class="alert" role="alert"><mat-icon aria-hidden="true">link_off</mat-icon>This reset link is incomplete. Request a new one.</div>
      <p class="footer"><a routerLink="/auth/forgot-password">Request a new link</a></p>
    } @else {
      @if (error()) { <div class="alert" role="alert"><mat-icon aria-hidden="true">error</mat-icon>{{ error() }}</div> }
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <mat-form-field>
          <mat-label>New password</mat-label>
          <input matInput type="password" formControlName="password" autocomplete="new-password" required />
          @if (form.controls.password.hasError('strongPassword')) { <mat-error>{{ form.controls.password.getError('strongPassword') }}</mat-error> }
        </mat-form-field>
        <mat-form-field>
          <mat-label>Confirm password</mat-label>
          <input matInput type="password" formControlName="confirm" autocomplete="new-password" required />
          @if (form.controls.confirm.hasError('mismatch')) { <mat-error>Passwords don't match</mat-error> }
        </mat-form-field>
        <button mat-flat-button class="submit" type="submit" [disabled]="loading()">
          @if (loading()) { <mat-spinner diameter="18" /> } Update password
        </button>
      </form>
    }
  `,
  styleUrl: './auth-form.scss',
})
export class ResetPasswordComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly email = input<string>();
  readonly token = input<string>();
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = inject(NonNullableFormBuilder).group({
    password: ['', [Validators.required, strongPassword]],
    confirm: ['', [Validators.required, matchField('password')]],
  });

  submit(): void {
    this.form.controls.confirm.updateValueAndValidity();
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading.set(true);
    this.auth.resetPassword(this.email()!, this.token()!, this.form.getRawValue().password).subscribe({
      next: () => { this.toast.success('Password updated. Please sign in.'); this.router.navigate(['/auth/login']); },
      error: (err: HttpErrorResponse) => { this.loading.set(false); this.error.set(describeHttpError(err)); },
    });
  }
}
