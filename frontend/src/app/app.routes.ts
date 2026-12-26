import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/guards/guards';
import { Role } from './core/models/models';

const BOOKKEEPERS: Role[] = ['Admin', 'Accountant', 'User'];

export const routes: Routes = [
  {
    path: 'auth',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/auth-layout.component').then((m) => m.AuthLayoutComponent),
    children: [
      { path: 'login', title: 'Sign in · Finance Tracker', loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent) },
      { path: 'register', title: 'Create account · Finance Tracker', loadComponent: () => import('./features/auth/register.component').then((m) => m.RegisterComponent) },
      { path: 'forgot-password', title: 'Forgot password · Finance Tracker', loadComponent: () => import('./features/auth/forgot-password.component').then((m) => m.ForgotPasswordComponent) },
      { path: 'reset-password', title: 'Reset password · Finance Tracker', loadComponent: () => import('./features/auth/reset-password.component').then((m) => m.ResetPasswordComponent) },
      { path: '', pathMatch: 'full', redirectTo: 'login' },
    ],
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/shell.component').then((m) => m.ShellComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Dashboard', loadComponent: () => import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent) },
      { path: 'transactions', title: 'Transactions', canActivate: [roleGuard], data: { roles: BOOKKEEPERS }, loadComponent: () => import('./features/transactions/transactions.component').then((m) => m.TransactionsComponent) },
      { path: 'accounts', title: 'Accounts', canActivate: [roleGuard], data: { roles: BOOKKEEPERS }, loadComponent: () => import('./features/accounts/accounts.component').then((m) => m.AccountsComponent) },
      { path: 'categories', title: 'Categories', canActivate: [roleGuard], data: { roles: BOOKKEEPERS }, loadComponent: () => import('./features/categories/categories.component').then((m) => m.CategoriesComponent) },
      { path: 'budgets', title: 'Budgets', canActivate: [roleGuard], data: { roles: BOOKKEEPERS }, loadComponent: () => import('./features/budgets/budgets.component').then((m) => m.BudgetsComponent) },
      { path: 'recurring', title: 'Recurring', canActivate: [roleGuard], data: { roles: BOOKKEEPERS }, loadComponent: () => import('./features/recurring/recurring.component').then((m) => m.RecurringComponent) },
      { path: 'reports', title: 'Reports', canActivate: [roleGuard], data: { roles: BOOKKEEPERS }, loadComponent: () => import('./features/reports/reports.component').then((m) => m.ReportsComponent) },
      { path: 'notifications', title: 'Notifications', loadComponent: () => import('./features/notifications/notifications.component').then((m) => m.NotificationsComponent) },
      { path: 'settings', title: 'Settings', loadComponent: () => import('./features/settings/settings.component').then((m) => m.SettingsComponent) },
      {
        path: 'admin',
        canActivate: [roleGuard],
        data: { roles: ['Admin'] },
        children: [
          { path: 'users', title: 'Users · Admin', loadComponent: () => import('./features/admin/admin-users.component').then((m) => m.AdminUsersComponent) },
          { path: 'audit-logs', title: 'Audit logs · Admin', loadComponent: () => import('./features/admin/audit-logs.component').then((m) => m.AuditLogsComponent) },
          { path: '', pathMatch: 'full', redirectTo: 'users' },
        ],
      },
      { path: 'forbidden', title: 'Access denied', loadComponent: () => import('./features/errors/error-pages.component').then((m) => m.ForbiddenComponent) },
    ],
  },
  { path: '**', title: 'Not found', loadComponent: () => import('./features/errors/error-pages.component').then((m) => m.NotFoundComponent) },
];
