import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@app/core/services/auth.service';
import { describeHttpError, serverFieldErrors } from '@app/core/interceptors/error.interceptor';
import { passwordScore, strongPassword } from './password-rules';

@Component({
  selector: 'ft-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Create your account</h1>
    <p class="sub">Start tracking in under a minute. We'll set up starter categories for you.</p>

    @if (error()) { <div class="alert" role="alert"><mat-icon aria-hidden="true">error</mat-icon>{{ error() }}</div> }

    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <mat-form-field>
        <mat-label>Full name</mat-label>
        <input matInput formControlName="fullName" autocomplete="name" required />
        <mat-icon matPrefix>person</mat-icon>
        @if (form.controls.fullName.invalid) { <mat-error>Name is required</mat-error> }
      </mat-form-field>

      <mat-form-field>
        <mat-label>Email</mat-label>
        <input matInput type="email" formControlName="email" autocomplete="email" required />
        <mat-icon matPrefix>mail</mat-icon>
        @if (form.controls.email.hasError('server')) { <mat-error>{{ form.controls.email.getError('server') }}</mat-error> }
        @else if (form.controls.email.invalid) { <mat-error>Enter a valid email</mat-error> }
      </mat-form-field>

      <mat-form-field>
        <mat-label>Password</mat-label>
        <input matInput type="password" formControlName="password" autocomplete="new-password" required aria-describedby="pw-strength" />
        <mat-icon matPrefix>lock</mat-icon>
        @if (form.controls.password.hasError('strongPassword')) { <mat-error>{{ form.controls.password.getError('strongPassword') }}</mat-error> }
        @else if (form.controls.password.hasError('required')) { <mat-error>Password is required</mat-error> }
      </mat-form-field>
      <div class="strength" id="pw-strength" [attr.aria-label]="'Password strength ' + strength().label">
        <div [style.width.%]="strength().pct" [style.background]="strength().color"></div>
      </div>

      <button mat-flat-button class="submit" type="submit" [disabled]="loading()">
        @if (loading()) { <mat-spinner diameter="18" /> } Create account
      </button>
    </form>
    <p class="footer">Already have an account? <a routerLink="/auth/login">Sign in</a></p>
  `,
  styleUrl: './auth-form.scss',
})
export class RegisterComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly form = this.fb.group({
    fullName: ['', [Validators.required, Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, strongPassword]],
  });

  private readonly pw = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  readonly strength = computed(() => {
    const s = passwordScore(this.pw());
    const labels = ['Too short', 'Weak', 'Weak', 'Fair', 'Good', 'Strong'];
    const colors = ['var(--ft-danger)', 'var(--ft-danger)', 'var(--ft-warning)', 'var(--ft-warning)', 'var(--ft-success)', 'var(--ft-success)'];
    return { pct: (s / 5) * 100, label: labels[s], color: colors[s] };
  });

  submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.loading.set(true);
    this.error.set(null);
    const { fullName, email, password } = this.form.getRawValue();
    this.auth.register(fullName, email, password).subscribe({
      next: () => this.router.navigate(['/dashboard']),
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        const fields = serverFieldErrors(err);
        for (const [k, msg] of Object.entries(fields)) this.form.get(k)?.setErrors({ server: msg });
        if (err.status === 409) this.form.controls.email.setErrors({ server: err.error?.title ?? 'Email already registered' });
        else if (!Object.keys(fields).length) this.error.set(describeHttpError(err));
      },
    });
  }
}
