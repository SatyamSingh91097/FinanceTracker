namespace FinanceTracker.Domain.Enums;

public enum AccountType { Bank = 1, Cash = 2, CreditCard = 3, Wallet = 4, Investment = 5, Loan = 6 }

public enum TransactionType { Income = 1, Expense = 2 }

public enum BudgetPeriod { Monthly = 1, Yearly = 2 }

public enum RecurrenceFrequency { Daily = 1, Weekly = 2, Monthly = 3, Yearly = 4 }

public enum NotificationType { BudgetWarning = 1, BudgetExceeded = 2, BillDue = 3, RecurringCreated = 4, System = 5 }

public enum ThemePreference { System = 0, Light = 1, Dark = 2 }
