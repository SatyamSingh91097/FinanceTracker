import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { AuthService } from '@app/core/services/auth.service';
import { describeHttpError } from '@app/core/interceptors/error.interceptor';

@Component({
  selector: 'ft-forgot-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Forgot password?</h1>
    <p class="sub">Enter your email and we'll send you a reset link.</p>

    @if (sent()) {
      <div class="alert alert--success" role="status">
        <mat-icon aria-hidden="true">mark_email_read</mat-icon>
        If an account exists for that email, a reset link is on its way. It expires in 1 hour.
      </div>
    } @else {
      @if (error()) { <div class="alert" role="alert"><mat-icon aria-hidden="true">error</mat-icon>{{ error() }}</div> }
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <mat-form-field>
          <mat-label>Email</mat-label>
          <input matInput type="email" formControlName="email" autocomplete="email" required />
          <mat-icon matPrefix>mail</mat-icon>
          @if (form.controls.email.invalid) { <mat-error>Enter a valid email</mat-error> }
        </mat-form-field>
        <button mat-flat-button class="submit" type="submit" [disabled]="loading()">
          @if (loading()) { <mat-spinner diameter="18" /> } Send reset link
        </button>
      </form>
    }
    <p class="footer"><a routerLink="/auth/login">Back to sign in</a></p>
  `,
  styleUrl: './auth-form.scss',
})
export class ForgotPasswordComponent {
  private readonly auth = inject(AuthService);
  readonly form = inject(NonNullableFormBuilder).group({ email: ['', [Validators.required, Validators.email]] });
  readonly loading = signal(false);
  readonly sent = signal(false);
  readonly error = signal<string | null>(null);

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading.set(true);
    this.auth.forgotPassword(this.form.getRawValue().email).subscribe({
      next: () => { this.loading.set(false); this.sent.set(true); },
      error: (err: HttpErrorResponse) => { this.loading.set(false); this.error.set(describeHttpError(err)); },
    });
  }
}
