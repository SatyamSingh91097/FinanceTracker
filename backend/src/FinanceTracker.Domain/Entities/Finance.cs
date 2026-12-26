using FinanceTracker.Domain.Common;
using FinanceTracker.Domain.Enums;

namespace FinanceTracker.Domain.Entities;

public class Account : AuditableEntity, IOwnedEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public string Name { get; set; } = string.Empty;
    public AccountType Type { get; set; }
    public string Currency { get; set; } = "INR";
    public decimal OpeningBalance { get; set; }
    /// <summary>Credit limit for credit cards; null for other types.</summary>
    public decimal? CreditLimit { get; set; }
    public string Color { get; set; } = "#4F46E5";
    public string Icon { get; set; } = "account_balance";
    public bool IsArchived { get; set; }

    public ICollection<Transaction> Transactions { get; set; } = new List<Transaction>();
}

public class Category : AuditableEntity, IOwnedEntity
{
    public Guid UserId { get; set; }
    public string Name { get; set; } = string.Empty;
    public TransactionType Type { get; set; }
    /// <summary>Material Symbols icon name.</summary>
    public string Icon { get; set; } = "category";
    public string Color { get; set; } = "#64748B";
    public Guid? ParentId { get; set; }
    public Category? Parent { get; set; }
    public ICollection<Category> Children { get; set; } = new List<Category>();
}

public class Transaction : AuditableEntity, IOwnedEntity
{
    public Guid UserId { get; set; }
    public Guid AccountId { get; set; }
    public Account? Account { get; set; }
    public Guid CategoryId { get; set; }
    public Category? Category { get; set; }
    public TransactionType Type { get; set; }
    /// <summary>Always positive. Direction is expressed by <see cref="Type"/>.</summary>
    public decimal Amount { get; set; }
    public DateOnly Date { get; set; }
    public string Description { get; set; } = string.Empty;
    public string? Notes { get; set; }
    public Guid? RecurringTransactionId { get; set; }
    public RecurringTransaction? RecurringTransaction { get; set; }

    public ICollection<Attachment> Attachments { get; set; } = new List<Attachment>();

    /// <summary>Signed amount: positive for income, negative for expense.</summary>
    public decimal SignedAmount => Type == TransactionType.Income ? Amount : -Amount;
}

public class Attachment : AuditableEntity
{
    public Guid TransactionId { get; set; }
    public Transaction? Transaction { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    /// <summary>Opaque key understood by IFileStorage (local path or blob name).</summary>
    public string StorageKey { get; set; } = string.Empty;
}

public class Budget : AuditableEntity, IOwnedEntity
{
    public Guid UserId { get; set; }
    public Guid CategoryId { get; set; }
    public Category? Category { get; set; }
    public decimal Amount { get; set; }
    public BudgetPeriod Period { get; set; }
    public int Year { get; set; }
    /// <summary>1-12 for monthly budgets, null for yearly.</summary>
    public int? Month { get; set; }
    public int AlertThresholdPercent { get; set; } = 80;
    /// <summary>
    /// Highest alert already sent for this period (0 = none, threshold, 100).
    /// Prevents duplicate notifications every time a transaction is added.
    /// </summary>
    public int LastAlertLevel { get; set; }

    public (DateOnly Start, DateOnly End) GetDateRange()
    {
        if (Period == BudgetPeriod.Yearly)
            return (new DateOnly(Year, 1, 1), new DateOnly(Year, 12, 31));
        var start = new DateOnly(Year, Month!.Value, 1);
        return (start, start.AddMonths(1).AddDays(-1));
    }
}

public class RecurringTransaction : AuditableEntity, IOwnedEntity
{
    public Guid UserId { get; set; }
    public Guid AccountId { get; set; }
    public Account? Account { get; set; }
    public Guid CategoryId { get; set; }
    public Category? Category { get; set; }
    public TransactionType Type { get; set; }
    public decimal Amount { get; set; }
    public string Description { get; set; } = string.Empty;
    public RecurrenceFrequency Frequency { get; set; }
    /// <summary>Every N units of <see cref="Frequency"/> (e.g. 2 + Weekly = fortnightly).</summary>
    public int Interval { get; set; } = 1;
    public DateOnly StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public DateOnly NextRunDate { get; set; }
    public DateOnly? LastRunDate { get; set; }
    /// <summary>When false the scheduler only sends a "bill due" reminder.</summary>
    public bool AutoCreate { get; set; } = true;
    public int ReminderDaysBefore { get; set; } = 2;
    public DateOnly? LastReminderFor { get; set; }
    public bool IsActive { get; set; } = true;

    /// <summary>Returns the occurrence after <paramref name="from"/>. Month-end dates clamp (Jan 31 → Feb 28).</summary>
    public DateOnly CalculateNext(DateOnly from) => Frequency switch
    {
        RecurrenceFrequency.Daily => from.AddDays(Interval),
        RecurrenceFrequency.Weekly => from.AddDays(7 * Interval),
        RecurrenceFrequency.Monthly => ClampToStartDay(from.AddMonths(Interval)),
        RecurrenceFrequency.Yearly => from.AddYears(Interval),
        _ => throw new InvalidOperationException($"Unknown frequency {Frequency}")
    };

    /// <summary>Moves NextRunDate forward; deactivates when past EndDate.</summary>
    public void Advance()
    {
        LastRunDate = NextRunDate;
        NextRunDate = CalculateNext(NextRunDate);
        if (EndDate.HasValue && NextRunDate > EndDate.Value) IsActive = false;
    }

    // Keeps "31st of every month" anchored to the original day where the month allows it.
    private DateOnly ClampToStartDay(DateOnly candidate)
    {
        var day = Math.Min(StartDate.Day, DateTime.DaysInMonth(candidate.Year, candidate.Month));
        return new DateOnly(candidate.Year, candidate.Month, day);
    }
}

public class Notification : BaseEntity, IOwnedEntity
{
    public Guid UserId { get; set; }
    public NotificationType Type { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string? Link { get; set; }
    public bool IsRead { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class AuditLog : BaseEntity
{
    public Guid? UserId { get; set; }
    public string? UserEmail { get; set; }
    /// <summary>Created / Updated / Deleted / Login / etc.</summary>
    public string Action { get; set; } = string.Empty;
    public string EntityName { get; set; } = string.Empty;
    public string? EntityId { get; set; }
    public string? OldValues { get; set; }
    public string? NewValues { get; set; }
    public string? IpAddress { get; set; }
    public DateTime Timestamp { get; set; }
}

/// <summary>Grants a Viewer read-only access to an owner's dashboard.</summary>
public class DashboardShare : BaseEntity
{
    public Guid OwnerId { get; set; }
    public User? Owner { get; set; }
    public Guid ViewerId { get; set; }
    public User? Viewer { get; set; }
    public DateTime CreatedAt { get; set; }
}
