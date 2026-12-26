using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Common.Models;
using FinanceTracker.Application.Features.Budgets;
using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FinanceTracker.Application.Features.Transactions;

public interface ITransactionService
{
    Task<PagedResult<TransactionDto>> GetPagedAsync(TransactionQuery query, CancellationToken ct);
    Task<TransactionDto> GetByIdAsync(Guid id, CancellationToken ct);
    Task<TransactionDto> CreateAsync(UpsertTransactionRequest request, Guid? userId, CancellationToken ct);
    Task<TransactionDto> UpdateAsync(Guid id, UpsertTransactionRequest request, CancellationToken ct);
    Task DeleteAsync(Guid id, CancellationToken ct);
    Task<FileResultDto> ExportCsvAsync(TransactionQuery query, CancellationToken ct);
    Task<ImportResult> ImportCsvAsync(Stream csv, Guid? userId, CancellationToken ct);
    Task<AttachmentDto> AddAttachmentAsync(Guid transactionId, Stream content, string fileName, string contentType, long size, CancellationToken ct);
    Task<(Stream Content, string ContentType, string FileName)> GetAttachmentAsync(Guid attachmentId, CancellationToken ct);
    Task DeleteAttachmentAsync(Guid attachmentId, CancellationToken ct);
}

public sealed class TransactionService : ITransactionService
{
    private const int MaxImportRows = 5000;
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;
    private readonly IBudgetService _budgets;
    private readonly ITransactionCsvService _csv;
    private readonly IFileStorage _storage;
    private readonly AppOptions _options;

    public TransactionService(IAppDbContext db, ICurrentUser user, IBudgetService budgets,
        ITransactionCsvService csv, IFileStorage storage, IOptions<AppOptions> options)
    {
        _db = db; _user = user; _budgets = budgets; _csv = csv; _storage = storage; _options = options.Value;
    }

    public async Task<PagedResult<TransactionDto>> GetPagedAsync(TransactionQuery q, CancellationToken ct)
    {
        var filtered = await BuildQueryAsync(q, ct);
        return await Project(ApplySort(filtered, q)).ToPagedResultAsync(q.Page, q.PageSize, ct);
    }

    public async Task<TransactionDto> GetByIdAsync(Guid id, CancellationToken ct)
    {
        var dto = await Project(_db.Transactions.AsNoTracking().Where(t => t.Id == id)).FirstOrDefaultAsync(ct)
                  ?? throw new NotFoundException(nameof(Transaction), id);
        var ownerId = await _db.Transactions.Where(t => t.Id == id).Select(t => t.UserId).FirstAsync(ct);
        _user.ResolveOwnerId(ownerId);
        return dto;
    }

    public async Task<TransactionDto> CreateAsync(UpsertTransactionRequest r, Guid? userId, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(userId);
        await ValidateReferencesAsync(r, ownerId, ct);
        var tx = new Transaction { UserId = ownerId };
        Apply(tx, r);
        _db.Transactions.Add(tx);
        await _db.SaveChangesAsync(ct);
        if (tx.Type == TransactionType.Expense) await _budgets.EvaluateAlertsAsync(ownerId, tx.CategoryId, tx.Date, ct);
        return await GetByIdAsync(tx.Id, ct);
    }

    public async Task<TransactionDto> UpdateAsync(Guid id, UpsertTransactionRequest r, CancellationToken ct)
    {
        var tx = await LoadOwnedAsync(id, ct);
        await ValidateReferencesAsync(r, tx.UserId, ct);
        Apply(tx, r);
        await _db.SaveChangesAsync(ct);
        if (tx.Type == TransactionType.Expense) await _budgets.EvaluateAlertsAsync(tx.UserId, tx.CategoryId, tx.Date, ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        var tx = await LoadOwnedAsync(id, ct);
        _db.Transactions.Remove(tx);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<FileResultDto> ExportCsvAsync(TransactionQuery q, CancellationToken ct)
    {
        var filtered = await BuildQueryAsync(q, ct);
        var rows = await ApplySort(filtered, q).Select(t => new TransactionCsvRow
        {
            Date = t.Date, Type = t.Type.ToString(), Amount = t.Amount, Account = t.Account!.Name,
            Category = t.Category!.Name, Description = t.Description, Notes = t.Notes
        }).Take(50_000).ToListAsync(ct);

        return new FileResultDto(_csv.Write(rows), "text/csv", $"transactions-{DateTime.UtcNow:yyyyMMdd}.csv");
    }

    public async Task<ImportResult> ImportCsvAsync(Stream csv, Guid? userId, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(userId);
        var (rows, parseErrors) = _csv.Read(csv);
        var errors = new List<string>(parseErrors);
        if (rows.Count > MaxImportRows) throw new BadRequestException($"A single import is limited to {MaxImportRows} rows.");

        // Lookup tables keyed case-insensitively by name.
        var accounts = await _db.Accounts.Where(a => a.UserId == ownerId)
            .ToDictionaryAsync(a => a.Name.ToUpperInvariant(), a => a.Id, ct);
        var categories = (await _db.Categories.Where(c => c.UserId == ownerId).ToListAsync(ct))
            .GroupBy(c => (c.Name.ToUpperInvariant(), c.Type))
            .ToDictionary(g => g.Key, g => g.First().Id);

        var imported = 0;
        var touchedCategories = new HashSet<(Guid, DateOnly)>();
        foreach (var (line, row) in rows)
        {
            if (!Enum.TryParse<TransactionType>(row.Type, true, out var type))
            { errors.Add($"Line {line}: unknown type '{row.Type}' (use Income or Expense)."); continue; }
            if (row.Amount <= 0) { errors.Add($"Line {line}: amount must be positive."); continue; }
            if (!accounts.TryGetValue(row.Account.Trim().ToUpperInvariant(), out var accountId))
            { errors.Add($"Line {line}: account '{row.Account}' not found."); continue; }
            if (!categories.TryGetValue((row.Category.Trim().ToUpperInvariant(), type), out var categoryId))
            { errors.Add($"Line {line}: {type} category '{row.Category}' not found."); continue; }
            if (string.IsNullOrWhiteSpace(row.Description)) { errors.Add($"Line {line}: description is required."); continue; }

            _db.Transactions.Add(new Transaction
            {
                UserId = ownerId, AccountId = accountId, CategoryId = categoryId, Type = type,
                Amount = Math.Round(row.Amount, 2), Date = row.Date,
                Description = row.Description.Trim()[..Math.Min(200, row.Description.Trim().Length)],
                Notes = row.Notes
            });
            if (type == TransactionType.Expense) touchedCategories.Add((categoryId, row.Date));
            imported++;
        }

        await _db.SaveChangesAsync(ct);
        foreach (var (categoryId, date) in touchedCategories.DistinctBy(x => (x.Item1, x.Item2.Year, x.Item2.Month)))
            await _budgets.EvaluateAlertsAsync(ownerId, categoryId, date, ct);

        return new ImportResult(imported, rows.Count - imported + parseErrors.Count, errors);
    }

    public async Task<AttachmentDto> AddAttachmentAsync(Guid transactionId, Stream content, string fileName,
        string contentType, long size, CancellationToken ct)
    {
        var tx = await LoadOwnedAsync(transactionId, ct);
        if (size <= 0 || size > _options.MaxAttachmentBytes)
            throw new BadRequestException($"File must be between 1 byte and {_options.MaxAttachmentBytes / 1024 / 1024} MB.");
        if (!_options.AllowedAttachmentTypes.Contains(contentType, StringComparer.OrdinalIgnoreCase))
            throw new BadRequestException("Only PNG, JPEG, WEBP and PDF files are allowed.");

        var safeName = Path.GetFileName(fileName);
        var key = await _storage.SaveAsync(content, safeName, ct);
        var attachment = new Attachment
        {
            TransactionId = tx.Id, FileName = safeName, ContentType = contentType, SizeBytes = size, StorageKey = key
        };
        _db.Attachments.Add(attachment);
        await _db.SaveChangesAsync(ct);
        return new AttachmentDto(attachment.Id, attachment.FileName, attachment.ContentType, attachment.SizeBytes, attachment.CreatedAt);
    }

    public async Task<(Stream Content, string ContentType, string FileName)> GetAttachmentAsync(Guid attachmentId, CancellationToken ct)
    {
        var att = await LoadAttachmentAsync(attachmentId, ct);
        return (await _storage.OpenReadAsync(att.StorageKey, ct), att.ContentType, att.FileName);
    }

    public async Task DeleteAttachmentAsync(Guid attachmentId, CancellationToken ct)
    {
        var att = await LoadAttachmentAsync(attachmentId, ct);
        _db.Attachments.Remove(att);
        await _db.SaveChangesAsync(ct);
        await _storage.DeleteAsync(att.StorageKey, ct);
    }

    // ---------- helpers ----------

    private async Task<IQueryable<Transaction>> BuildQueryAsync(TransactionQuery q, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(q.UserId);
        var query = _db.Transactions.AsNoTracking().Where(t => t.UserId == ownerId);

        if (q.From.HasValue) query = query.Where(t => t.Date >= q.From);
        if (q.To.HasValue) query = query.Where(t => t.Date <= q.To);
        if (q.AccountId.HasValue) query = query.Where(t => t.AccountId == q.AccountId);
        if (q.Type.HasValue) query = query.Where(t => t.Type == q.Type);
        if (q.MinAmount.HasValue) query = query.Where(t => t.Amount >= q.MinAmount);
        if (q.MaxAmount.HasValue) query = query.Where(t => t.Amount <= q.MaxAmount);
        if (q.CategoryId.HasValue)
        {
            // Filtering by a parent category also includes its sub-categories.
            var ids = await _db.Categories.Where(c => c.Id == q.CategoryId || c.ParentId == q.CategoryId)
                .Select(c => c.Id).ToListAsync(ct);
            query = query.Where(t => ids.Contains(t.CategoryId));
        }
        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var term = q.Search.Trim();
            query = query.Where(t => t.Description.Contains(term) || (t.Notes != null && t.Notes.Contains(term)));
        }
        return query;
    }

    private static IQueryable<Transaction> ApplySort(IQueryable<Transaction> q, TransactionQuery p)
    {
        var desc = p.SortDir == "desc";
        return p.SortBy.ToLowerInvariant() switch
        {
            "amount" => desc ? q.OrderByDescending(t => t.Amount) : q.OrderBy(t => t.Amount),
            "description" => desc ? q.OrderByDescending(t => t.Description) : q.OrderBy(t => t.Description),
            _ => desc ? q.OrderByDescending(t => t.Date).ThenByDescending(t => t.CreatedAt)
                      : q.OrderBy(t => t.Date).ThenBy(t => t.CreatedAt)
        };
    }

    /// <summary>Shared projection (also used by the dashboard, which has its own access rules).</summary>
    internal static IQueryable<TransactionDto> Project(IQueryable<Transaction> q) => q.Select(t => new TransactionDto(
        t.Id, t.AccountId, t.Account!.Name, t.CategoryId, t.Category!.Name, t.Category.Color, t.Category.Icon,
        t.Type, t.Amount, t.Date, t.Description, t.Notes, t.RecurringTransactionId,
        t.Attachments.Select(a => new AttachmentDto(a.Id, a.FileName, a.ContentType, a.SizeBytes, a.CreatedAt)).ToList()));

    private async Task ValidateReferencesAsync(UpsertTransactionRequest r, Guid ownerId, CancellationToken ct)
    {
        var account = await _db.Accounts.AsNoTracking().FirstOrDefaultAsync(a => a.Id == r.AccountId && a.UserId == ownerId, ct)
                      ?? throw new BadRequestException("Account not found.");
        if (account.IsArchived) throw new BadRequestException("Cannot add transactions to an archived account.");
        var category = await _db.Categories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == r.CategoryId && c.UserId == ownerId, ct)
                       ?? throw new BadRequestException("Category not found.");
        if (category.Type != r.Type) throw new BadRequestException($"Category '{category.Name}' is for {category.Type} transactions.");
    }

    private async Task<Transaction> LoadOwnedAsync(Guid id, CancellationToken ct)
    {
        var tx = await _db.Transactions.FirstOrDefaultAsync(t => t.Id == id, ct) ?? throw new NotFoundException(nameof(Transaction), id);
        _user.ResolveOwnerId(tx.UserId);
        return tx;
    }

    private async Task<Attachment> LoadAttachmentAsync(Guid id, CancellationToken ct)
    {
        var att = await _db.Attachments.Include(a => a.Transaction).FirstOrDefaultAsync(a => a.Id == id, ct)
                  ?? throw new NotFoundException(nameof(Attachment), id);
        _user.ResolveOwnerId(att.Transaction!.UserId);
        return att;
    }

    private static void Apply(Transaction t, UpsertTransactionRequest r)
    {
        t.AccountId = r.AccountId; t.CategoryId = r.CategoryId; t.Type = r.Type; t.Amount = Math.Round(r.Amount, 2);
        t.Date = r.Date; t.Description = r.Description.Trim(); t.Notes = string.IsNullOrWhiteSpace(r.Notes) ? null : r.Notes.Trim();
    }
}
