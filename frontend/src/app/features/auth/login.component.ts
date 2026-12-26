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
import { describeHttpError } from '@app/core/interceptors/error.interceptor';

@Component({
  selector: 'ft-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Welcome back</h1>
    <p class="sub">Sign in to continue to your dashboard.</p>

    @if (error()) {
      <div class="alert" role="alert"><mat-icon aria-hidden="true">error</mat-icon>{{ error() }}</div>
    }

    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-form-field>
        <mat-label>Email</mat-label>
        <input matInput type="email" formControlName="email" autocomplete="email" required />
        <mat-icon matPrefix>mail</mat-icon>
        @if (form.controls.email.hasError('required')) { <mat-error>Email is required</mat-error> }
        @else if (form.controls.email.hasError('email')) { <mat-error>Enter a valid email</mat-error> }
      </mat-form-field>

      <mat-form-field>
        <mat-label>Password</mat-label>
        <input matInput [type]="showPassword() ? 'text' : 'password'" formControlName="password" autocomplete="current-password" required />
        <mat-icon matPrefix>lock</mat-icon>
        <button mat-icon-button matSuffix type="button" (click)="showPassword.set(!showPassword())"
                [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'">
          <mat-icon>{{ showPassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
        </button>
        @if (form.controls.password.hasError('required')) { <mat-error>Password is required</mat-error> }
      </mat-form-field>

      <div class="row">
        <span></span>
        <a routerLink="/auth/forgot-password">Forgot password?</a>
      </div>

      <button mat-flat-button class="submit" type="submit" [disabled]="loading()">
        @if (loading()) { <mat-spinner diameter="18" /> } Sign in
      </button>
    </form>

    <p class="footer">New here? <a routerLink="/auth/register">Create an account</a></p>
  `,
  styleUrl: './auth-form.scss',
})
export class LoginComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** Bound from ?returnUrl= via withComponentInputBinding. */
  readonly returnUrl = input<string>();

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly showPassword = signal(false);

  readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading.set(true);
    this.error.set(null);
    const { email, password } = this.form.getRawValue();
    this.auth.login(email, password).subscribe({
      next: () => this.router.navigateByUrl(this.safeReturnUrl()),
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(err.status === 401 ? (err.error?.title ?? 'Invalid email or password.') : describeHttpError(err));
      },
    });
  }

  /** Only allow in-app paths to prevent open redirects. */
  private safeReturnUrl(): string {
    const url = this.returnUrl();
    return url && url.startsWith('/') && !url.startsWith('//') ? url : '/dashboard';
  }
}
