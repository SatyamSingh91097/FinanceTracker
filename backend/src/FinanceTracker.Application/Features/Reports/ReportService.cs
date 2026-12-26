using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Common.Models;
using FinanceTracker.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.Application.Features.Reports;

public sealed record ReportCategoryRow(string Category, string? ParentCategory, TransactionType Type, int Count, decimal Amount, decimal Percent);
public sealed record ReportMonthRow(string Month, decimal Income, decimal Expense, decimal Net);
public sealed record ReportAccountRow(string Account, decimal Income, decimal Expense, decimal Net);
public sealed record ReportTopExpense(DateOnly Date, string Description, string Category, string Account, decimal Amount);

public sealed record ReportDto(DateOnly From, DateOnly To, string OwnerName, string Currency,
    decimal TotalIncome, decimal TotalExpense, decimal Net, decimal SavingsRate, int TransactionCount,
    IReadOnlyList<ReportCategoryRow> ByCategory, IReadOnlyList<ReportMonthRow> ByMonth,
    IReadOnlyList<ReportAccountRow> ByAccount, IReadOnlyList<ReportTopExpense> TopExpenses);

/// <summary>PDF/Excel rendering is an Infrastructure concern (QuestPDF / ClosedXML).</summary>
public interface IReportExporter
{
    byte[] ToPdf(ReportDto report);
    byte[] ToExcel(ReportDto report);
}

public interface IReportService
{
    Task<ReportDto> GetSummaryAsync(Guid? userId, DateOnly from, DateOnly to, Guid? accountId, CancellationToken ct);
    Task<FileResultDto> ExportAsync(Guid? userId, DateOnly from, DateOnly to, Guid? accountId, string format, CancellationToken ct);
}

public sealed class ReportService : IReportService
{
    private const int MaxRangeDays = 366 * 5;
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;
    private readonly IReportExporter _exporter;

    public ReportService(IAppDbContext db, ICurrentUser user, IReportExporter exporter) { _db = db; _user = user; _exporter = exporter; }

    public async Task<ReportDto> GetSummaryAsync(Guid? userId, DateOnly from, DateOnly to, Guid? accountId, CancellationToken ct)
    {
        if (from > to) throw new BadRequestException("'from' must be on or before 'to'.");
        if (to.DayNumber - from.DayNumber > MaxRangeDays) throw new BadRequestException("Report range cannot exceed 5 years.");

        var ownerId = _user.ResolveOwnerId(userId);
        var q = _db.Transactions.AsNoTracking().Where(t => t.UserId == ownerId && t.Date >= from && t.Date <= to);
        if (accountId.HasValue) q = q.Where(t => t.AccountId == accountId);

        var byCategoryRaw = await q.GroupBy(t => new { t.Category!.Name, Parent = t.Category.Parent != null ? t.Category.Parent.Name : null, t.Type })
            .Select(g => new { g.Key.Name, g.Key.Parent, g.Key.Type, Count = g.Count(), Total = g.Sum(t => t.Amount) })
            .ToListAsync(ct);

        var income = byCategoryRaw.Where(x => x.Type == TransactionType.Income).Sum(x => x.Total);
        var expense = byCategoryRaw.Where(x => x.Type == TransactionType.Expense).Sum(x => x.Total);

        var byCategory = byCategoryRaw
            .Select(x => new ReportCategoryRow(x.Name, x.Parent, x.Type, x.Count, x.Total,
                Pct(x.Total, x.Type == TransactionType.Income ? income : expense)))
            .OrderBy(x => x.Type).ThenByDescending(x => x.Amount).ToList();

        var byMonthRaw = await q.GroupBy(t => new { t.Date.Year, t.Date.Month })
            .Select(g => new
            {
                g.Key.Year, g.Key.Month,
                Income = g.Where(t => t.Type == TransactionType.Income).Sum(t => t.Amount),
                Expense = g.Where(t => t.Type == TransactionType.Expense).Sum(t => t.Amount)
            }).OrderBy(x => x.Year).ThenBy(x => x.Month).ToListAsync(ct);
        var byMonth = byMonthRaw.Select(m => new ReportMonthRow(new DateOnly(m.Year, m.Month, 1).ToString("MMM yyyy"),
            m.Income, m.Expense, m.Income - m.Expense)).ToList();

        var byAccount = await q.GroupBy(t => t.Account!.Name)
            .Select(g => new ReportAccountRow(g.Key,
                g.Where(t => t.Type == TransactionType.Income).Sum(t => t.Amount),
                g.Where(t => t.Type == TransactionType.Expense).Sum(t => t.Amount),
                g.Where(t => t.Type == TransactionType.Income).Sum(t => t.Amount) - g.Where(t => t.Type == TransactionType.Expense).Sum(t => t.Amount)))
            .ToListAsync(ct);

        var top = await q.Where(t => t.Type == TransactionType.Expense).OrderByDescending(t => t.Amount).Take(10)
            .Select(t => new ReportTopExpense(t.Date, t.Description, t.Category!.Name, t.Account!.Name, t.Amount))
            .ToListAsync(ct);

        var owner = await _db.Users.AsNoTracking().Where(u => u.Id == ownerId)
            .Select(u => new { u.FullName, Currency = u.Settings != null ? u.Settings.Currency : "INR" }).FirstAsync(ct);

        return new ReportDto(from, to, owner.FullName, owner.Currency, income, expense, income - expense,
            income == 0 ? 0 : Math.Round((income - expense) / income * 100m, 1),
            byCategoryRaw.Sum(x => x.Count), byCategory, byMonth, byAccount.OrderByDescending(a => a.Expense).ToList(), top);
    }

    public async Task<FileResultDto> ExportAsync(Guid? userId, DateOnly from, DateOnly to, Guid? accountId, string format, CancellationToken ct)
    {
        var report = await GetSummaryAsync(userId, from, to, accountId, ct);
        var stamp = $"{from:yyyyMMdd}-{to:yyyyMMdd}";
        return format.ToLowerInvariant() switch
        {
            "pdf" => new FileResultDto(_exporter.ToPdf(report), "application/pdf", $"finance-report-{stamp}.pdf"),
            "xlsx" or "excel" => new FileResultDto(_exporter.ToExcel(report),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", $"finance-report-{stamp}.xlsx"),
            _ => throw new BadRequestException("Format must be 'pdf' or 'xlsx'.")
        };
    }

    private static decimal Pct(decimal part, decimal total) => total == 0 ? 0 : Math.Round(part / total * 100m, 1);
}
