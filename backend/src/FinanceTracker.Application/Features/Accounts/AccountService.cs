using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Common.Validation;
using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.Application.Features.Accounts;

public sealed record AccountDto(Guid Id, string Name, AccountType Type, string Currency, decimal OpeningBalance,
    decimal CurrentBalance, decimal? CreditLimit, string Color, string Icon, bool IsArchived, int TransactionCount);

public sealed record UpsertAccountRequest(string Name, AccountType Type, string Currency, decimal OpeningBalance,
    decimal? CreditLimit, string Color, string Icon, bool IsArchived = false);

public sealed class UpsertAccountRequestValidator : AbstractValidator<UpsertAccountRequest>
{
    public UpsertAccountRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Type).IsInEnum();
        RuleFor(x => x.Currency).CurrencyCode();
        RuleFor(x => x.OpeningBalance).PrecisionScale(18, 2, true);
        RuleFor(x => x.CreditLimit).GreaterThan(0).When(x => x.CreditLimit.HasValue);
        RuleFor(x => x.Color).HexColor();
        RuleFor(x => x.Icon).NotEmpty().MaximumLength(50);
    }
}

public interface IAccountService
{
    Task<IReadOnlyList<AccountDto>> GetAllAsync(Guid? userId, bool includeArchived, CancellationToken ct);
    Task<AccountDto> GetByIdAsync(Guid id, CancellationToken ct);
    Task<AccountDto> CreateAsync(UpsertAccountRequest request, Guid? userId, CancellationToken ct);
    Task<AccountDto> UpdateAsync(Guid id, UpsertAccountRequest request, CancellationToken ct);
    Task DeleteAsync(Guid id, CancellationToken ct);
}

public sealed class AccountService : IAccountService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;

    public AccountService(IAppDbContext db, ICurrentUser user) { _db = db; _user = user; }

    public async Task<IReadOnlyList<AccountDto>> GetAllAsync(Guid? userId, bool includeArchived, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(userId);
        var query = _db.Accounts.AsNoTracking().Where(a => a.UserId == ownerId);
        if (!includeArchived) query = query.Where(a => !a.IsArchived);
        return await Project(query.OrderBy(a => a.Name)).ToListAsync(ct);
    }

    public async Task<AccountDto> GetByIdAsync(Guid id, CancellationToken ct)
    {
        var account = await Project(_db.Accounts.AsNoTracking().Where(a => a.Id == id)).FirstOrDefaultAsync(ct)
                      ?? throw new NotFoundException(nameof(Account), id);
        await EnsureAccessAsync(id, ct);
        return account;
    }

    public async Task<AccountDto> CreateAsync(UpsertAccountRequest r, Guid? userId, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(userId);
        var account = new Account { UserId = ownerId };
        Apply(account, r);
        _db.Accounts.Add(account);
        await _db.SaveChangesAsync(ct);
        return await GetByIdAsync(account.Id, ct);
    }

    public async Task<AccountDto> UpdateAsync(Guid id, UpsertAccountRequest r, CancellationToken ct)
    {
        var account = await LoadOwnedAsync(id, ct);
        Apply(account, r);
        await _db.SaveChangesAsync(ct);
        return await GetByIdAsync(id, ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        var account = await LoadOwnedAsync(id, ct);
        if (await _db.Transactions.AnyAsync(t => t.AccountId == id, ct))
            throw new ConflictException("Account has transactions. Archive it instead of deleting.");
        _db.Accounts.Remove(account); // converted to soft delete by interceptor
        await _db.SaveChangesAsync(ct);
    }

    private async Task<Account> LoadOwnedAsync(Guid id, CancellationToken ct)
    {
        var account = await _db.Accounts.FirstOrDefaultAsync(a => a.Id == id, ct)
                      ?? throw new NotFoundException(nameof(Account), id);
        _user.ResolveOwnerId(account.UserId); // throws if caller may not touch this owner's data
        return account;
    }

    private async Task EnsureAccessAsync(Guid id, CancellationToken ct)
    {
        var ownerId = await _db.Accounts.Where(a => a.Id == id).Select(a => a.UserId).FirstAsync(ct);
        _user.ResolveOwnerId(ownerId);
    }

    private static void Apply(Account a, UpsertAccountRequest r)
    {
        a.Name = r.Name.Trim();
        a.Type = r.Type;
        a.Currency = r.Currency;
        a.OpeningBalance = r.OpeningBalance;
        a.CreditLimit = r.Type == AccountType.CreditCard ? r.CreditLimit : null;
        a.Color = r.Color;
        a.Icon = r.Icon;
        a.IsArchived = r.IsArchived;
    }

    // Balance is derived, never stored, so it can't drift from the ledger.
    private static IQueryable<AccountDto> Project(IQueryable<Account> q) => q.Select(a => new AccountDto(
        a.Id, a.Name, a.Type, a.Currency, a.OpeningBalance,
        a.OpeningBalance
            + (a.Transactions.Where(t => t.Type == TransactionType.Income).Sum(t => (decimal?)t.Amount) ?? 0m)
            - (a.Transactions.Where(t => t.Type == TransactionType.Expense).Sum(t => (decimal?)t.Amount) ?? 0m),
        a.CreditLimit, a.Color, a.Icon, a.IsArchived, a.Transactions.Count));
}
