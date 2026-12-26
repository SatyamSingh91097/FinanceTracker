using FinanceTracker.Application;
using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Features.Budgets;
using FinanceTracker.Application.Features.Transactions;
using FinanceTracker.Domain.Common;
using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using FinanceTracker.Infrastructure.Services;
using FinanceTracker.UnitTests.Common;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Moq;

namespace FinanceTracker.UnitTests.Transactions;

public sealed class TransactionServiceTests
{
    private readonly FakeClock _clock = new();
    private readonly FakeCurrentUser _user = new();
    private readonly Infrastructure.Persistence.AppDbContext _db;
    private readonly TransactionService _sut;
    private readonly Account _account;
    private readonly Category _salary;
    private readonly Category _food;

    public TransactionServiceTests()
    {
        _db = TestDb.Create(_user, _clock);
        _account = new Account { UserId = _user.UserId, Name = "Bank", Type = AccountType.Bank };
        _salary = new Category { UserId = _user.UserId, Name = "Salary", Type = TransactionType.Income };
        _food = new Category { UserId = _user.UserId, Name = "Food", Type = TransactionType.Expense };
        _db.AddRange(_account, _salary, _food);
        _db.SaveChanges();
        _sut = new TransactionService(_db, _user, Mock.Of<IBudgetService>(), new TransactionCsvService(),
            Mock.Of<IFileStorage>(), Options.Create(new AppOptions()));
    }

    [Fact]
    public async Task Create_rejects_category_of_wrong_type()
    {
        var act = () => _sut.CreateAsync(new UpsertTransactionRequest(_account.Id, _salary.Id, TransactionType.Expense, 100, new DateOnly(2026, 3, 1), "x", null), null, default);
        await act.Should().ThrowAsync<BadRequestException>();
    }

    [Fact]
    public async Task User_cannot_touch_another_users_transaction()
    {
        var other = new Transaction { UserId = Guid.NewGuid(), AccountId = _account.Id, CategoryId = _food.Id, Type = TransactionType.Expense, Amount = 5, Date = new DateOnly(2026, 3, 1), Description = "theirs" };
        _db.Transactions.Add(other);
        await _db.SaveChangesAsync();

        await FluentActions.Awaiting(() => _sut.DeleteAsync(other.Id, default)).Should().ThrowAsync<ForbiddenException>();
    }

    [Fact]
    public async Task Accountant_can_read_other_users_data()
    {
        _user.Role = Roles.Accountant;
        var ownerId = Guid.NewGuid();
        var result = await _sut.GetPagedAsync(new TransactionQuery { UserId = ownerId }, default);
        result.TotalCount.Should().Be(0);
    }

    [Fact]
    public async Task Delete_is_soft_and_writes_audit_log()
    {
        var created = await _sut.CreateAsync(new UpsertTransactionRequest(_account.Id, _food.Id, TransactionType.Expense, 250, new DateOnly(2026, 3, 2), "Lunch", null), null, default);
        await _sut.DeleteAsync(created.Id, default);

        (await _db.Transactions.AnyAsync(t => t.Id == created.Id)).Should().BeFalse();
        (await _db.Transactions.IgnoreQueryFilters().SingleAsync(t => t.Id == created.Id)).IsDeleted.Should().BeTrue();
        (await _db.AuditLogs.AnyAsync(a => a.EntityId == created.Id.ToString() && a.Action == "Deleted")).Should().BeTrue();
    }

    [Fact]
    public async Task Import_creates_valid_rows_and_reports_bad_ones()
    {
        var csv = "Date,Type,Amount,Account,Category,Description\n" +
                  "2026-03-01,Income,50000,Bank,Salary,March salary\n" +
                  "2026-03-02,Expense,300,Bank,Food,Groceries\n" +
                  "2026-03-03,Expense,100,Unknown,Food,Bad account\n";
        using var stream = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(csv));

        var result = await _sut.ImportCsvAsync(stream, null, default);

        result.Imported.Should().Be(2);
        result.Errors.Should().ContainSingle().Which.Should().Contain("Unknown");
    }
}
