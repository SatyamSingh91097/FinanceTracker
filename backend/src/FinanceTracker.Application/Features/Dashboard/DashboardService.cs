using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Features.Transactions;
using FinanceTracker.Domain.Common;
using FinanceTracker.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.Application.Features.Dashboard;

public sealed record KpiDto(decimal TotalIncome, decimal TotalExpense, decimal NetFlow, decimal TotalBalance, decimal SavingsRate,
    decimal IncomeChangePercent, decimal ExpenseChangePercent);
public sealed record MonthlyTrendPoint(int Year, int Month, string Label, decimal Income, decimal Expense);
public sealed record CategoryAmount(Guid CategoryId, string Name, string Color, string Icon, decimal Amount, decimal Percent);
public sealed record BudgetVsActual(Guid CategoryId, string Category, string Color, decimal Budget, decimal Actual);

public sealed record DashboardDto(DateOnly From, DateOnly To, string Currency, KpiDto Kpis,
    IReadOnlyList<MonthlyTrendPoint> MonthlyTrend, IReadOnlyList<CategoryAmount> CategoryBreakdown,
    IReadOnlyList<BudgetVsActual> BudgetVsActual, IReadOnlyList<TransactionDto> RecentTransactions);

public interface IDashboardService
{
    Task<DashboardDto> GetAsync(Guid? ownerId, DateOnly? from, DateOnly? to, CancellationToken ct);
}

public sealed class DashboardService : IDashboardService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;
    private readonly IDateTimeProvider _clock;

    public DashboardService(IAppDbContext db, ICurrentUser user, IDateTimeProvider clock)
    { _db = db; _user = user; _clock = clock; }

    public async Task<DashboardDto> GetAsync(Guid? ownerId, DateOnly? from, DateOnly? to, CancellationToken ct)
    {
        var userId = await ResolveDashboardOwnerAsync(ownerId, ct);
        var today = _clock.Today;
        var end = to ?? new DateOnly(today.Year, today.Month, 1).AddMonths(1).AddDays(-1);
        var start = from ?? new DateOnly(end.Year, end.Month, 1);
        if (start > end) throw new BadRequestException("'from' must be on or before 'to'.");

        var tx = _db.Transactions.AsNoTracking().Where(t => t.UserId == userId);

        // ---- KPIs (current range vs previous range of equal length) ----
        var (income, expense) = await SumAsync(tx, start, end, ct);
        var length = end.DayNumber - start.DayNumber + 1;
        var (prevIncome, prevExpense) = await SumAsync(tx, start.AddDays(-length), start.AddDays(-1), ct);

        var opening = await _db.Accounts.Where(a => a.UserId == userId && !a.IsArchived).SumAsync(a => (decimal?)a.OpeningBalance, ct) ?? 0m;
        var ledger = await tx.Where(t => !t.Account!.IsArchived)
            .SumAsync(t => (decimal?)(t.Type == TransactionType.Income ? t.Amount : -t.Amount), ct) ?? 0m;

        var kpis = new KpiDto(income, expense, income - expense, opening + ledger,
            income == 0 ? 0 : Math.Round((income - expense) / income * 100m, 1),
            ChangePercent(prevIncome, income), ChangePercent(prevExpense, expense));

        // ---- 12-month trend ending at 'end' ----
        var trendStart = new DateOnly(end.Year, end.Month, 1).AddMonths(-11);
        var grouped = await tx.Where(t => t.Date >= trendStart && t.Date <= end)
            .GroupBy(t => new { t.Date.Year, t.Date.Month, t.Type })
            .Select(g => new { g.Key.Year, g.Key.Month, g.Key.Type, Total = g.Sum(t => t.Amount) })
            .ToListAsync(ct);
        var trend = Enumerable.Range(0, 12).Select(i =>
        {
            var m = trendStart.AddMonths(i);
            decimal Get(TransactionType type) => grouped.Where(g => g.Year == m.Year && g.Month == m.Month && g.Type == type).Sum(g => g.Total);
            return new MonthlyTrendPoint(m.Year, m.Month, m.ToString("MMM yy"), Get(TransactionType.Income), Get(TransactionType.Expense));
        }).ToList();

        // ---- Expense breakdown rolled up to top-level categories ----
        var raw = await tx.Where(t => t.Type == TransactionType.Expense && t.Date >= start && t.Date <= end)
            .GroupBy(t => new
            {
                Id = t.Category!.ParentId ?? t.CategoryId,
                Name = t.Category.Parent != null ? t.Category.Parent.Name : t.Category.Name,
                Color = t.Category.Parent != null ? t.Category.Parent.Color : t.Category.Color,
                Icon = t.Category.Parent != null ? t.Category.Parent.Icon : t.Category.Icon,
            })
            .Select(g => new { g.Key.Id, g.Key.Name, g.Key.Color, g.Key.Icon, Total = g.Sum(t => t.Amount) })
            .OrderByDescending(x => x.Total).ToListAsync(ct);
        var breakdown = raw.Select(r => new CategoryAmount(r.Id, r.Name, r.Color, r.Icon, r.Total,
            expense == 0 ? 0 : Math.Round(r.Total / expense * 100m, 1))).ToList();

        // ---- Budget vs actual for the month containing 'end' ----
        var budgets = await _db.Budgets.AsNoTracking().Include(b => b.Category)
            .Where(b => b.UserId == userId && b.Period == BudgetPeriod.Monthly && b.Year == end.Year && b.Month == end.Month)
            .ToListAsync(ct);
        var monthStart = new DateOnly(end.Year, end.Month, 1);
        var monthEnd = monthStart.AddMonths(1).AddDays(-1);
        var bva = new List<BudgetVsActual>();
        foreach (var b in budgets)
        {
            var actual = await tx.Where(t => t.Type == TransactionType.Expense && t.Date >= monthStart && t.Date <= monthEnd &&
                                             (t.CategoryId == b.CategoryId || t.Category!.ParentId == b.CategoryId))
                .SumAsync(t => (decimal?)t.Amount, ct) ?? 0m;
            bva.Add(new BudgetVsActual(b.CategoryId, b.Category!.Name, b.Category.Color, b.Amount, actual));
        }

        // Queried directly (not via ITransactionService) because Viewers reach this through a share,
        // which the generic ownership check would reject.
        var recent = await TransactionService.Project(tx.OrderByDescending(t => t.Date).ThenByDescending(t => t.CreatedAt).Take(8))
            .ToListAsync(ct);
        var currency = await _db.UserSettings.Where(s => s.UserId == userId).Select(s => s.Currency).FirstOrDefaultAsync(ct) ?? "INR";

        return new DashboardDto(start, end, currency, kpis, trend, breakdown, bva, recent);
    }

    /// <summary>
    /// Owner/Admin/Accountant follow normal ownership rules; anyone else needs a DashboardShare.
    /// Viewers are always routed through shares.
    /// </summary>
    private async Task<Guid> ResolveDashboardOwnerAsync(Guid? requested, CancellationToken ct)
    {
        if (requested is null || requested == _user.UserId)
        {
            if (_user.Role == Roles.Viewer)
            {
                // A Viewer has no data of their own: default to the first dashboard shared with them.
                var first = await _db.DashboardShares.Where(s => s.ViewerId == _user.UserId)
                    .OrderBy(s => s.CreatedAt).Select(s => (Guid?)s.OwnerId).FirstOrDefaultAsync(ct);
                return first ?? throw new ForbiddenException("No dashboards have been shared with you yet.");
            }
            return _user.UserId;
        }
        if (Roles.CanAccessAllData(_user.Role)) return requested.Value;
        var shared = await _db.DashboardShares.AnyAsync(s => s.OwnerId == requested && s.ViewerId == _user.UserId, ct);
        return shared ? requested.Value : throw new ForbiddenException("This dashboard has not been shared with you.");
    }

    private static async Task<(decimal Income, decimal Expense)> SumAsync(IQueryable<Domain.Entities.Transaction> tx, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var sums = await tx.Where(t => t.Date >= from && t.Date <= to)
            .GroupBy(t => t.Type).Select(g => new { g.Key, Total = g.Sum(t => t.Amount) }).ToListAsync(ct);
        return (sums.FirstOrDefault(s => s.Key == TransactionType.Income)?.Total ?? 0m,
                sums.FirstOrDefault(s => s.Key == TransactionType.Expense)?.Total ?? 0m);
    }

    private static decimal ChangePercent(decimal previous, decimal current) =>
        previous == 0 ? (current == 0 ? 0 : 100) : Math.Round((current - previous) / previous * 100m, 1);
}
