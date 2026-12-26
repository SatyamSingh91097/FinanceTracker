using FinanceTracker.Application.Common.Models;
using FinanceTracker.Application.Common.Validation;
using FinanceTracker.Domain.Enums;
using FluentValidation;

namespace FinanceTracker.Application.Features.Transactions;

public sealed record AttachmentDto(Guid Id, string FileName, string ContentType, long SizeBytes, DateTime CreatedAt);

public sealed record TransactionDto(Guid Id, Guid AccountId, string AccountName, Guid CategoryId, string CategoryName,
    string CategoryColor, string CategoryIcon, TransactionType Type, decimal Amount, DateOnly Date, string Description,
    string? Notes, Guid? RecurringTransactionId, IReadOnlyList<AttachmentDto> Attachments);

public sealed record UpsertTransactionRequest(Guid AccountId, Guid CategoryId, TransactionType Type, decimal Amount,
    DateOnly Date, string Description, string? Notes);

public sealed record TransactionQuery : PageQuery
{
    public Guid? UserId { get; init; }
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public Guid? CategoryId { get; init; }
    public Guid? AccountId { get; init; }
    public TransactionType? Type { get; init; }
    public string? Search { get; init; }
    public decimal? MinAmount { get; init; }
    public decimal? MaxAmount { get; init; }
    /// <summary>date | amount | description</summary>
    public string SortBy { get; init; } = "date";
    /// <summary>asc | desc</summary>
    public string SortDir { get; init; } = "desc";
}

public sealed record ImportResult(int Imported, int Skipped, IReadOnlyList<string> Errors);

/// <summary>Flat row shape used for CSV import/export.</summary>
public sealed class TransactionCsvRow
{
    public DateOnly Date { get; set; }
    public string Type { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public string Account { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string? Notes { get; set; }
}

/// <summary>CSV serialization is an infrastructure concern (CsvHelper), abstracted here.</summary>
public interface ITransactionCsvService
{
    byte[] Write(IEnumerable<TransactionCsvRow> rows);
    /// <summary>Returns parsed rows and per-line parse errors.</summary>
    (IReadOnlyList<(int Line, TransactionCsvRow Row)> Rows, IReadOnlyList<string> Errors) Read(Stream csv);
}

public sealed class UpsertTransactionRequestValidator : AbstractValidator<UpsertTransactionRequest>
{
    public UpsertTransactionRequestValidator()
    {
        RuleFor(x => x.AccountId).NotEmpty();
        RuleFor(x => x.CategoryId).NotEmpty();
        RuleFor(x => x.Type).IsInEnum();
        RuleFor(x => x.Amount).Money();
        RuleFor(x => x.Date).NotEmpty()
            .Must(d => d <= DateOnly.FromDateTime(DateTime.UtcNow.AddYears(1))).WithMessage("Date is too far in the future.")
            .Must(d => d.Year >= 1990).WithMessage("Date is too far in the past.");
        RuleFor(x => x.Description).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Notes).MaximumLength(1000);
    }
}

public sealed class TransactionQueryValidator : AbstractValidator<TransactionQuery>
{
    private static readonly string[] SortFields = { "date", "amount", "description" };
    public TransactionQueryValidator()
    {
        RuleFor(x => x).Must(q => q.From is null || q.To is null || q.From <= q.To)
            .WithName("To").WithMessage("'To' must be on or after 'From'.");
        RuleFor(x => x.SortBy).Must(s => SortFields.Contains(s.ToLowerInvariant())).WithMessage("Invalid sort field.");
        RuleFor(x => x.SortDir).Must(s => s is "asc" or "desc").WithMessage("SortDir must be asc or desc.");
        RuleFor(x => x.Search).MaximumLength(100);
    }
}
