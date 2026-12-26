using FinanceTracker.Application.Features.Budgets;
using FinanceTracker.Application.Features.Notifications;
using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using FinanceTracker.UnitTests.Common;
using FluentAssertions;
using Moq;

namespace FinanceTracker.UnitTests.Budgets;

public sealed class BudgetServiceTests
{
    private readonly FakeClock _clock = new();
    private readonly FakeCurrentUser _user = new();
    private readonly Infrastructure.Persistence.AppDbContext _db;
    private readonly Mock<INotificationService> _notifications = new();
    private readonly BudgetService _sut;
    private readonly Category _food;
    private readonly Category _groceries;
    private readonly Account _account;

    public BudgetServiceTests()
    {
        _db = TestDb.Create(_user, _clock);
        _food = new Category { UserId = _user.UserId, Name = "Food", Type = TransactionType.Expense };
        _groceries = new Category { UserId = _user.UserId, Name = "Groceries", Type = TransactionType.Expense, ParentId = _food.Id };
        _account = new Account { UserId = _user.UserId, Name = "Bank", Type = AccountType.Bank };
        _db.AddRange(_food, _groceries, _account);
        _db.Budgets.Add(new Budget { UserId = _user.UserId, CategoryId = _food.Id, Amount = 1000, Period = BudgetPeriod.Monthly, Year = 2026, Month = 3, AlertThresholdPercent = 80 });
        _db.SaveChanges();
        _sut = new BudgetService(_db, _user, _notifications.Object);
    }

    private async Task Spend(decimal amount, Category category)
    {
        _db.Transactions.Add(new Transaction { UserId = _user.UserId, AccountId = _account.Id, CategoryId = category.Id, Type = TransactionType.Expense, Amount = amount, Date = new DateOnly(2026, 3, 10), Description = "x" });
        await _db.SaveChangesAsync();
        await _sut.EvaluateAlertsAsync(_user.UserId, category.Id, new DateOnly(2026, 3, 10), default);
    }

    [Fact]
    public async Task Subcategory_spend_counts_toward_parent_budget_and_warns_once()
    {
        await Spend(850, _groceries);
        await Spend(10, _groceries); // still in warning band → no duplicate alert

        _notifications.Verify(n => n.CreateAsync(_user.UserId, NotificationType.BudgetWarning, It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<string?>(), true, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Exceeding_budget_sends_exceeded_notification()
    {
        await Spend(1200, _food);
        _notifications.Verify(n => n.CreateAsync(_user.UserId, NotificationType.BudgetExceeded, It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<string?>(), true, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task GetAsync_reports_spent_and_status()
    {
        await Spend(500, _groceries);
        var budgets = await _sut.GetAsync(null, 2026, 3, default);
        budgets.Should().ContainSingle().Which.Should().Match<BudgetDto>(b => b.Spent == 500 && b.Status == "ok" && b.PercentUsed == 50);
    }
}
