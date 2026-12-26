using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Common.Validation;
using FinanceTracker.Application.Features.Budgets;
using FinanceTracker.Application.Features.Notifications;
using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FinanceTracker.Application.Features.Recurring;

public sealed record RecurringTransactionDto(Guid Id, Guid AccountId, string AccountName, Guid CategoryId, string CategoryName,
    string CategoryColor, string CategoryIcon, TransactionType Type, decimal Amount, string Description,
    RecurrenceFrequency Frequency, int Interval, DateOnly StartDate, DateOnly? EndDate, DateOnly NextRunDate,
    DateOnly? LastRunDate, bool AutoCreate, int ReminderDaysBefore, bool IsActive);

public sealed record UpsertRecurringRequest(Guid AccountId, Guid CategoryId, TransactionType Type, decimal Amount, string Description,
    RecurrenceFrequency Frequency, int Interval, DateOnly StartDate, DateOnly? EndDate, bool AutoCreate, int ReminderDaysBefore, bool IsActive = true);

public sealed class UpsertRecurringRequestValidator : AbstractValidator<UpsertRecurringRequest>
{
    public UpsertRecurringRequestValidator()
    {
        RuleFor(x => x.AccountId).NotEmpty();
        RuleFor(x => x.CategoryId).NotEmpty();
        RuleFor(x => x.Type).IsInEnum();
        RuleFor(x => x.Amount).Money();
        RuleFor(x => x.Description).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Frequency).IsInEnum();
        RuleFor(x => x.Interval).InclusiveBetween(1, 365);
        RuleFor(x => x.EndDate).GreaterThanOrEqualTo(x => x.StartDate).When(x => x.EndDate.HasValue);
        RuleFor(x => x.ReminderDaysBefore).InclusiveBetween(0, 30);
    }
}

public sealed record ProcessResult(int TransactionsCreated, int RemindersSent);

public interface IRecurringTransactionService
{
    Task<IReadOnlyList<RecurringTransactionDto>> GetAllAsync(Guid? userId, CancellationToken ct);
    Task<RecurringTransactionDto> CreateAsync(UpsertRecurringRequest request, Guid? userId, CancellationToken ct);
    Task<RecurringTransactionDto> UpdateAsync(Guid id, UpsertRecurringRequest request, CancellationToken ct);
    Task DeleteAsync(Guid id, CancellationToken ct);
    /// <summary>Skips the next occurrence without creating a transaction.</summary>
    Task<RecurringTransactionDto> SkipNextAsync(Guid id, CancellationToken ct);
    /// <summary>Called by the background scheduler for all users. Idempotent per day.</summary>
    Task<ProcessResult> ProcessDueAsync(DateOnly today, CancellationToken ct);
}

public sealed class RecurringTransactionService : IRecurringTransactionService
{
    private const int MaxCatchUpOccurrences = 400; // guards against runaway loops for daily items after long downtime
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;
    private readonly INotificationService _notifications;
    private readonly IBudgetService _budgets;
    private readonly ILogger<RecurringTransactionService> _logger;

    public RecurringTransactionService(IAppDbContext db, ICurrentUser user, INotificationService notifications,
        IBudgetService budgets, ILogger<RecurringTransactionService> logger)
    { _db = db; _user = user; _notifications = notifications; _budgets = budgets; _logger = logger; }

    public async Task<IReadOnlyList<RecurringTransactionDto>> GetAllAsync(Guid? userId, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(userId);
        return await Project(_db.RecurringTransactions.AsNoTracking()
                .Where(r => r.UserId == ownerId)
                .OrderByDescending(r => r.IsActive)
                .ThenBy(r => r.NextRunDate))
            .ToListAsync(ct);
    }

    public async Task<RecurringTransactionDto> CreateAsync(UpsertRecurringRequest r, Guid? userId, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(userId);
        await ValidateReferencesAsync(r, ownerId, ct);
        var item = new RecurringTransaction { UserId = ownerId };
        Apply(item, r, resetSchedule: true);
        _db.RecurringTransactions.Add(item);
        await _db.SaveChangesAsync(ct);
        return await GetDtoAsync(item.Id, ct);
    }

    public async Task<RecurringTransactionDto> UpdateAsync(Guid id, UpsertRecurringRequest r, CancellationToken ct)
    {
        var item = await LoadOwnedAsync(id, ct);
        await ValidateReferencesAsync(r, item.UserId, ct);
        var scheduleChanged = item.StartDate != r.StartDate || item.Frequency != r.Frequency || item.Interval != r.Interval;
        Apply(item, r, scheduleChanged);
        await _db.SaveChangesAsync(ct);
        return await GetDtoAsync(id, ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        var item = await LoadOwnedAsync(id, ct);
        _db.RecurringTransactions.Remove(item);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<RecurringTransactionDto> SkipNextAsync(Guid id, CancellationToken ct)
    {
        var item = await LoadOwnedAsync(id, ct);
        item.NextRunDate = item.CalculateNext(item.NextRunDate);
        if (item.EndDate.HasValue && item.NextRunDate > item.EndDate) item.IsActive = false;
        await _db.SaveChangesAsync(ct);
        return await GetDtoAsync(id, ct);
    }

    public async Task<ProcessResult> ProcessDueAsync(DateOnly today, CancellationToken ct)
    {
        var created = 0;
        var reminders = 0;

        // 1) Auto-create due entries (with catch-up for missed days).
        var due = await _db.RecurringTransactions.Include(r => r.Account)
            .Where(r => r.IsActive && r.AutoCreate && r.NextRunDate <= today).ToListAsync(ct);

        foreach (var item in due)
        {
            if (item.Account is null || item.Account.IsArchived) { item.IsActive = false; continue; }
            var guard = 0;
            while (item.IsActive && item.NextRunDate <= today && guard++ < MaxCatchUpOccurrences)
            {
                _db.Transactions.Add(new Transaction
                {
                    UserId = item.UserId, AccountId = item.AccountId, CategoryId = item.CategoryId, Type = item.Type,
                    Amount = item.Amount, Date = item.NextRunDate, Description = item.Description,
                    Notes = "Auto-generated from recurring schedule", RecurringTransactionId = item.Id
                });
                created++;
                item.Advance();
            }
            await _db.SaveChangesAsync(ct);

            if (item.Type == TransactionType.Expense)
                await _budgets.EvaluateAlertsAsync(item.UserId, item.CategoryId, item.LastRunDate ?? today, ct);
            await _notifications.CreateAsync(item.UserId, NotificationType.RecurringCreated,
                $"Recorded: {item.Description}", $"{item.Type} of {item.Amount:N2} was added automatically.",
                "/transactions", sendEmail: false, ct);
        }

        // 2) "Bill due soon" reminders, including manual (AutoCreate = false) schedules.
        var upcoming = await _db.RecurringTransactions
            .Where(r => r.IsActive && r.Type == TransactionType.Expense && r.NextRunDate >= today &&
                        (r.LastReminderFor == null || r.LastReminderFor != r.NextRunDate))
            .ToListAsync(ct);
        foreach (var item in upcoming.Where(r => r.NextRunDate.AddDays(-r.ReminderDaysBefore) <= today))
        {
            var when = item.NextRunDate == today ? "today" : $"on {item.NextRunDate:dd MMM yyyy}";
            await _notifications.CreateAsync(item.UserId, NotificationType.BillDue, $"Bill due {when}: {item.Description}",
                $"{item.Description} ({item.Amount:N2}) is due {when}." + (item.AutoCreate ? " It will be recorded automatically." : ""),
                "/recurring", sendEmail: true, ct);
            item.LastReminderFor = item.NextRunDate;
            reminders++;
        }

        // 3) Manual schedules whose date has passed roll forward to the next occurrence.
        var passedManual = await _db.RecurringTransactions
            .Where(r => r.IsActive && !r.AutoCreate && r.NextRunDate < today).ToListAsync(ct);
        foreach (var item in passedManual)
            while (item.IsActive && item.NextRunDate < today) item.Advance();

        await _db.SaveChangesAsync(ct);
        if (created > 0 || reminders > 0)
            _logger.LogInformation("Recurring run {Date}: {Created} transactions, {Reminders} reminders", today, created, reminders);
        return new ProcessResult(created, reminders);
    }

    private async Task<RecurringTransactionDto> GetDtoAsync(Guid id, CancellationToken ct) =>
        await Project(_db.RecurringTransactions.AsNoTracking().Where(r => r.Id == id)).FirstAsync(ct);

    private static IQueryable<RecurringTransactionDto> Project(IQueryable<RecurringTransaction> q) => q.Select(r =>
        new RecurringTransactionDto(r.Id, r.AccountId, r.Account!.Name, r.CategoryId, r.Category!.Name, r.Category.Color,
            r.Category.Icon, r.Type, r.Amount, r.Description, r.Frequency, r.Interval, r.StartDate, r.EndDate,
            r.NextRunDate, r.LastRunDate, r.AutoCreate, r.ReminderDaysBefore, r.IsActive));

    private async Task ValidateReferencesAsync(UpsertRecurringRequest r, Guid ownerId, CancellationToken ct)
    {
        if (!await _db.Accounts.AnyAsync(a => a.Id == r.AccountId && a.UserId == ownerId && !a.IsArchived, ct))
            throw new BadRequestException("Account not found.");
        var category = await _db.Categories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == r.CategoryId && c.UserId == ownerId, ct)
                       ?? throw new BadRequestException("Category not found.");
        if (category.Type != r.Type) throw new BadRequestException("Category type does not match transaction type.");
    }

    private async Task<RecurringTransaction> LoadOwnedAsync(Guid id, CancellationToken ct)
    {
        var item = await _db.RecurringTransactions.FirstOrDefaultAsync(r => r.Id == id, ct)
                   ?? throw new NotFoundException(nameof(RecurringTransaction), id);
        _user.ResolveOwnerId(item.UserId);
        return item;
    }

    private static void Apply(RecurringTransaction i, UpsertRecurringRequest r, bool resetSchedule)
    {
        i.AccountId = r.AccountId; i.CategoryId = r.CategoryId; i.Type = r.Type; i.Amount = Math.Round(r.Amount, 2);
        i.Description = r.Description.Trim(); i.Frequency = r.Frequency; i.Interval = r.Interval;
        i.StartDate = r.StartDate; i.EndDate = r.EndDate; i.AutoCreate = r.AutoCreate;
        i.ReminderDaysBefore = r.ReminderDaysBefore; i.IsActive = r.IsActive;
        if (resetSchedule) { i.NextRunDate = r.StartDate; i.LastReminderFor = null; }
    }
}
