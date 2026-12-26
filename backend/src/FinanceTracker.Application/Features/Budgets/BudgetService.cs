using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Common.Validation;
using FinanceTracker.Application.Features.Notifications;
using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.Application.Features.Budgets;

public sealed record BudgetDto(Guid Id, Guid CategoryId, string CategoryName, string CategoryColor, string CategoryIcon,
    decimal Amount, BudgetPeriod Period, int Year, int? Month, int AlertThresholdPercent,
    decimal Spent, decimal Remaining, decimal PercentUsed, string Status);

public sealed record UpsertBudgetRequest(Guid CategoryId, decimal Amount, BudgetPeriod Period, int Year, int? Month, int AlertThresholdPercent = 80);

public sealed class UpsertBudgetRequestValidator : AbstractValidator<UpsertBudgetRequest>
{
    public UpsertBudgetRequestValidator()
    {
        RuleFor(x => x.CategoryId).NotEmpty();
        RuleFor(x => x.Amount).Money();
        RuleFor(x => x.Period).IsInEnum();
        RuleFor(x => x.Year).InclusiveBetween(2000, 2100);
        RuleFor(x => x.Month).NotNull().InclusiveBetween(1, 12).When(x => x.Period == BudgetPeriod.Monthly)
            .WithMessage("Month (1-12) is required for monthly budgets.");
        RuleFor(x => x.Month).Null().When(x => x.Period == BudgetPeriod.Yearly)
            .WithMessage("Month must be empty for yearly budgets.");
        RuleFor(x => x.AlertThresholdPercent).InclusiveBetween(1, 100);
    }
}

public interface IBudgetService
{
    Task<IReadOnlyList<BudgetDto>> GetAsync(Guid? userId, int year, int? month, CancellationToken ct);
    Task<BudgetDto> CreateAsync(UpsertBudgetRequest request, Guid? userId, CancellationToken ct);
    Task<BudgetDto> UpdateAsync(Guid id, UpsertBudgetRequest request, CancellationToken ct);
    Task DeleteAsync(Guid id, CancellationToken ct);
    /// <summary>Sends warning/exceeded notifications for budgets touched by an expense on <paramref name="date"/>.</summary>
    Task EvaluateAlertsAsync(Guid userId, Guid categoryId, DateOnly date, CancellationToken ct);
}

public sealed class BudgetService : IBudgetService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;
    private readonly INotificationService _notifications;

    public BudgetService(IAppDbContext db, ICurrentUser user, INotificationService notifications)
    { _db = db; _user = user; _notifications = notifications; }

    public async Task<IReadOnlyList<BudgetDto>> GetAsync(Guid? userId, int year, int? month, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(userId);
        // For a month view show that month's budgets plus the year's yearly budgets.
        var budgets = await _db.Budgets.AsNoTracking().Include(b => b.Category)
            .Where(b => b.UserId == ownerId && b.Year == year &&
                        (month == null || b.Period == BudgetPeriod.Yearly || b.Month == month))
            .OrderBy(b => b.Period).ThenBy(b => b.Month).ThenBy(b => b.Category!.Name)
            .ToListAsync(ct);

        var result = new List<BudgetDto>(budgets.Count);
        foreach (var b in budgets) result.Add(ToDto(b, await GetSpentAsync(b, ct)));
        return result;
    }

    public async Task<BudgetDto> CreateAsync(UpsertBudgetRequest r, Guid? userId, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(userId);
        await ValidateAsync(r, ownerId, null, ct);
        var budget = new Budget { UserId = ownerId };
        Apply(budget, r);
        _db.Budgets.Add(budget);
        await _db.SaveChangesAsync(ct);
        await _db.Budgets.Entry(budget).Reference(b => b.Category).LoadAsync(ct);
        return ToDto(budget, await GetSpentAsync(budget, ct));
    }

    public async Task<BudgetDto> UpdateAsync(Guid id, UpsertBudgetRequest r, CancellationToken ct)
    {
        var budget = await LoadOwnedAsync(id, ct);
        await ValidateAsync(r, budget.UserId, id, ct);
        Apply(budget, r);
        budget.LastAlertLevel = 0; // amount/threshold changed: re-evaluate from scratch
        await _db.SaveChangesAsync(ct);
        await EvaluateBudgetAsync(budget, ct);
        return ToDto(budget, await GetSpentAsync(budget, ct));
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        var budget = await LoadOwnedAsync(id, ct);
        _db.Budgets.Remove(budget);
        await _db.SaveChangesAsync(ct);
    }

    public async Task EvaluateAlertsAsync(Guid userId, Guid categoryId, DateOnly date, CancellationToken ct)
    {
        // A budget on a parent category also covers expenses in its sub-categories.
        var parentId = await _db.Categories.Where(c => c.Id == categoryId).Select(c => c.ParentId).FirstOrDefaultAsync(ct);
        var budgets = await _db.Budgets.Include(b => b.Category)
            .Where(b => b.UserId == userId &&
                        (b.CategoryId == categoryId || (parentId.HasValue && b.CategoryId == parentId.Value)) &&
                        b.Year == date.Year &&
                        (b.Period == BudgetPeriod.Yearly || b.Month == date.Month))
            .ToListAsync(ct);

        foreach (var budget in budgets) await EvaluateBudgetAsync(budget, ct);
    }

    private async Task EvaluateBudgetAsync(Budget budget, CancellationToken ct)
    {
        var spent = await GetSpentAsync(budget, ct);
        var percent = budget.Amount == 0 ? 0 : spent / budget.Amount * 100m;
        var level = percent >= 100 ? 100 : percent >= budget.AlertThresholdPercent ? budget.AlertThresholdPercent : 0;

        if (level > budget.LastAlertLevel)
        {
            var period = budget.Period == BudgetPeriod.Monthly
                ? new DateOnly(budget.Year, budget.Month!.Value, 1).ToString("MMM yyyy")
                : budget.Year.ToString();
            var name = budget.Category?.Name ?? "Category";
            if (level == 100)
                await _notifications.CreateAsync(budget.UserId, NotificationType.BudgetExceeded,
                    $"Budget exceeded: {name}",
                    $"You've spent {spent:N2} of your {budget.Amount:N2} {name} budget for {period} ({percent:N0}%).",
                    "/budgets", sendEmail: true, ct);
            else
                await _notifications.CreateAsync(budget.UserId, NotificationType.BudgetWarning,
                    $"Budget at {percent:N0}%: {name}",
                    $"You've used {percent:N0}% of your {name} budget for {period}. {budget.Amount - spent:N2} remaining.",
                    "/budgets", sendEmail: true, ct);
        }

        if (level != budget.LastAlertLevel)
        {
            budget.LastAlertLevel = level; // also resets downward when expenses are deleted
            await _db.SaveChangesAsync(ct);
        }
    }

    private async Task<decimal> GetSpentAsync(Budget b, CancellationToken ct)
    {
        var (start, end) = b.GetDateRange();
        return await _db.Transactions
            .Where(t => t.UserId == b.UserId && t.Type == TransactionType.Expense && t.Date >= start && t.Date <= end &&
                        (t.CategoryId == b.CategoryId || t.Category!.ParentId == b.CategoryId))
            .SumAsync(t => (decimal?)t.Amount, ct) ?? 0m;
    }

    private async Task ValidateAsync(UpsertBudgetRequest r, Guid ownerId, Guid? selfId, CancellationToken ct)
    {
        var category = await _db.Categories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == r.CategoryId && c.UserId == ownerId, ct)
                       ?? throw new BadRequestException("Category not found.");
        if (category.Type != TransactionType.Expense) throw new BadRequestException("Budgets can only be set on expense categories.");
        var month = r.Period == BudgetPeriod.Monthly ? r.Month : null;
        if (await _db.Budgets.AnyAsync(b => b.UserId == ownerId && b.CategoryId == r.CategoryId && b.Period == r.Period &&
                                            b.Year == r.Year && b.Month == month && b.Id != selfId, ct))
            throw new ConflictException("A budget for this category and period already exists.");
    }

    private async Task<Budget> LoadOwnedAsync(Guid id, CancellationToken ct)
    {
        var b = await _db.Budgets.Include(x => x.Category).FirstOrDefaultAsync(x => x.Id == id, ct)
                ?? throw new NotFoundException(nameof(Budget), id);
        _user.ResolveOwnerId(b.UserId);
        return b;
    }

    private static void Apply(Budget b, UpsertBudgetRequest r)
    {
        b.CategoryId = r.CategoryId; b.Amount = r.Amount; b.Period = r.Period; b.Year = r.Year;
        b.Month = r.Period == BudgetPeriod.Monthly ? r.Month : null; b.AlertThresholdPercent = r.AlertThresholdPercent;
    }

    internal static BudgetDto ToDto(Budget b, decimal spent)
    {
        var pct = b.Amount == 0 ? 0 : Math.Round(spent / b.Amount * 100m, 1);
        var status = pct >= 100 ? "exceeded" : pct >= b.AlertThresholdPercent ? "warning" : "ok";
        return new BudgetDto(b.Id, b.CategoryId, b.Category?.Name ?? "", b.Category?.Color ?? "#64748B",
            b.Category?.Icon ?? "category", b.Amount, b.Period, b.Year, b.Month, b.AlertThresholdPercent,
            spent, b.Amount - spent, pct, status);
    }
}
