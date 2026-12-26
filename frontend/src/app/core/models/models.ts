/** Mirrors backend DTOs (FinanceTracker.Application). Enums serialize as strings. */

export type Role = 'Admin' | 'Accountant' | 'User' | 'Viewer';
export type TransactionType = 'Income' | 'Expense';
export type AccountType = 'Bank' | 'Cash' | 'CreditCard' | 'Wallet' | 'Investment' | 'Loan';
export type BudgetPeriod = 'Monthly' | 'Yearly';
export type RecurrenceFrequency = 'Daily' | 'Weekly' | 'Monthly' | 'Yearly';
export type NotificationType = 'BudgetWarning' | 'BudgetExceeded' | 'BillDue' | 'RecurringCreated' | 'System';
export type ThemePreference = 'System' | 'Light' | 'Dark';

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface ProblemDetails {
  title?: string;
  status?: number;
  detail?: string;
  traceId?: string;
  errors?: Record<string, string[]>;
}

// ---------- Auth ----------
export interface User {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}
export interface AuthResponse {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
  user: User;
}

// ---------- Accounts / categories ----------
export interface Account {
  id: string;
  name: string;
  type: AccountType;
  currency: string;
  openingBalance: number;
  currentBalance: number;
  creditLimit?: number | null;
  color: string;
  icon: string;
  isArchived: boolean;
  transactionCount: number;
}
export type UpsertAccount = Omit<Account, 'id' | 'currentBalance' | 'transactionCount'>;

export interface Category {
  id: string;
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
  parentId?: string | null;
  children: Category[];
}
export interface UpsertCategory { name: string; type: TransactionType; icon: string; color: string; parentId?: string | null; }

// ---------- Transactions ----------
export interface Attachment { id: string; fileName: string; contentType: string; sizeBytes: number; createdAt: string; }
export interface Transaction {
  id: string;
  accountId: string;
  accountName: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  type: TransactionType;
  amount: number;
  date: string; // yyyy-MM-dd
  description: string;
  notes?: string | null;
  recurringTransactionId?: string | null;
  attachments: Attachment[];
}
export interface UpsertTransaction {
  accountId: string;
  categoryId: string;
  type: TransactionType;
  amount: number;
  date: string;
  description: string;
  notes?: string | null;
}
export interface TransactionQuery {
  page?: number;
  pageSize?: number;
  from?: string | null;
  to?: string | null;
  categoryId?: string | null;
  accountId?: string | null;
  type?: TransactionType | null;
  search?: string | null;
  sortBy?: 'date' | 'amount' | 'description';
  sortDir?: 'asc' | 'desc';
}
export interface ImportResult { imported: number; skipped: number; errors: string[]; }

// ---------- Budgets ----------
export interface Budget {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  amount: number;
  period: BudgetPeriod;
  year: number;
  month?: number | null;
  alertThresholdPercent: number;
  spent: number;
  remaining: number;
  percentUsed: number;
  status: 'ok' | 'warning' | 'exceeded';
}
export interface UpsertBudget { categoryId: string; amount: number; period: BudgetPeriod; year: number; month?: number | null; alertThresholdPercent: number; }

// ---------- Dashboard ----------
export interface Kpis {
  totalIncome: number;
  totalExpense: number;
  netFlow: number;
  totalBalance: number;
  savingsRate: number;
  incomeChangePercent: number;
  expenseChangePercent: number;
}
export interface MonthlyTrendPoint { year: number; month: number; label: string; income: number; expense: number; }
export interface CategoryAmount { categoryId: string; name: string; color: string; icon: string; amount: number; percent: number; }
export interface BudgetVsActual { categoryId: string; category: string; color: string; budget: number; actual: number; }
export interface Dashboard {
  from: string;
  to: string;
  currency: string;
  kpis: Kpis;
  monthlyTrend: MonthlyTrendPoint[];
  categoryBreakdown: CategoryAmount[];
  budgetVsActual: BudgetVsActual[];
  recentTransactions: Transaction[];
}
export interface Share { id: string; userId: string; fullName: string; email: string; createdAt: string; }

// ---------- Reports ----------
export interface Report {
  from: string;
  to: string;
  ownerName: string;
  currency: string;
  totalIncome: number;
  totalExpense: number;
  net: number;
  savingsRate: number;
  transactionCount: number;
  byCategory: { category: string; parentCategory?: string | null; type: TransactionType; count: number; amount: number; percent: number }[];
  byMonth: { month: string; income: number; expense: number; net: number }[];
  byAccount: { account: string; income: number; expense: number; net: number }[];
  topExpenses: { date: string; description: string; category: string; account: string; amount: number }[];
}

// ---------- Recurring ----------
export interface RecurringTransaction {
  id: string;
  accountId: string;
  accountName: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string;
  type: TransactionType;
  amount: number;
  description: string;
  frequency: RecurrenceFrequency;
  interval: number;
  startDate: string;
  endDate?: string | null;
  nextRunDate: string;
  lastRunDate?: string | null;
  autoCreate: boolean;
  reminderDaysBefore: number;
  isActive: boolean;
}
export interface UpsertRecurring {
  accountId: string;
  categoryId: string;
  type: TransactionType;
  amount: number;
  description: string;
  frequency: RecurrenceFrequency;
  interval: number;
  startDate: string;
  endDate?: string | null;
  autoCreate: boolean;
  reminderDaysBefore: number;
  isActive: boolean;
}

// ---------- Notifications / settings ----------
export interface AppNotification { id: string; type: NotificationType; title: string; message: string; link?: string | null; isRead: boolean; createdAt: string; }
export interface Settings {
  currency: string;
  theme: ThemePreference;
  dateFormat: string;
  locale: string;
  emailNotifications: boolean;
  defaultBudgetAlertPercent: number;
}

// ---------- Admin ----------
export interface UserLookup { id: string; fullName: string; email: string; role: Role; }
export interface AuditLog {
  id: string;
  userId?: string | null;
  userEmail?: string | null;
  action: string;
  entityName: string;
  entityId?: string | null;
  oldValues?: string | null;
  newValues?: string | null;
  ipAddress?: string | null;
  timestamp: string;
}
export interface AdminStats { totalUsers: number; activeUsers: number; transactionsLast30Days: number; usersByRole: Record<string, number | undefined>; }
