import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { AdminApi } from '@app/core/api/admin-api';
import { Role, User } from '@app/core/models/models';
import { serverFieldErrors } from '@app/core/interceptors/error.interceptor';
import { ToastService } from '@app/core/services/toast.service';
import { strongPassword } from '../auth/password-rules';

export const ROLE_INFO: Record<Role, string> = {
  Admin: 'Full control, user management, audit logs',
  Accountant: "Manage anyone's transactions, budgets, reports",
  User: 'Manage own accounts, transactions, budgets',
  Viewer: 'Read-only access to shared dashboards',
};

@Component({
  selector: 'ft-user-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ data ? 'Edit user' : 'New user' }}</h2>
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-dialog-content>
        <mat-form-field class="full-width"><mat-label>Full name</mat-label><input matInput formControlName="fullName" required cdkFocusInitial /></mat-form-field>
        <mat-form-field class="full-width"><mat-label>Email</mat-label><input matInput type="email" formControlName="email" required />
          @if (form.controls.email.hasError('server')) { <mat-error>{{ form.controls.email.getError('server') }}</mat-error> }
          @else if (form.controls.email.invalid) { <mat-error>Enter a valid email</mat-error> }
        </mat-form-field>
        @if (!data) {
          <mat-form-field class="full-width"><mat-label>Temporary password</mat-label><input matInput type="text" formControlName="password" autocomplete="off" />
            @if (form.controls.password.hasError('strongPassword')) { <mat-error>{{ form.controls.password.getError('strongPassword') }}</mat-error> }
            <mat-hint>Share it securely; they can change it in Settings.</mat-hint>
          </mat-form-field>
        }
        <mat-form-field class="full-width top"><mat-label>Role</mat-label>
          <mat-select formControlName="role">
            @for (r of roles; track r) { <mat-option [value]="r">{{ r }} <span class="ft-muted">— {{ info[r] }}</span></mat-option> }
          </mat-select>
        </mat-form-field>
        @if (data) { <mat-slide-toggle formControlName="isActive">Active (can sign in)</mat-slide-toggle> }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancel</button>
        <button mat-flat-button type="submit" [disabled]="saving()">Save</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `.top { margin-top: 8px; }`,
})
export class UserDialogComponent {
  readonly data = inject<User | undefined>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<UserDialogComponent>);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(ToastService);
  readonly roles = Object.keys(ROLE_INFO) as Role[];
  readonly info = ROLE_INFO;
  readonly saving = signal(false);

  readonly form = inject(NonNullableFormBuilder).group({
    fullName: [this.data?.fullName ?? '', [Validators.required, Validators.maxLength(100)]],
    email: [this.data?.email ?? '', [Validators.required, Validators.email]],
    password: ['', this.data ? [] : [Validators.required, strongPassword]],
    role: [this.data?.role ?? ('User' as Role)],
    isActive: [this.data?.isActive ?? true],
  });

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    this.saving.set(true);
    const req = this.data
      ? this.api.updateUser(this.data.id, { fullName: v.fullName, email: v.email, role: v.role, isActive: v.isActive })
      : this.api.createUser({ fullName: v.fullName, email: v.email, password: v.password, role: v.role });
    req.subscribe({
      next: (u) => { this.toast.success('User saved'); this.ref.close(u); },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        if (err.status === 409) this.form.controls.email.setErrors({ server: err.error?.title ?? 'Email already in use' });
        for (const [k, msg] of Object.entries(serverFieldErrors(err))) this.form.get(k)?.setErrors({ server: msg });
      },
    });
  }
}
