using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Features.Auth;
using FinanceTracker.Domain.Common;
using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FinanceTracker.Infrastructure.Persistence.Seed;

/// <summary>
/// Applies migrations and seeds demo users + six months of realistic data.
/// Demo password for every seeded account: <c>Demo@12345</c>.
/// </summary>
public sealed class DbSeeder
{
    public const string DemoPassword = "Demo@12345";
    private readonly AppDbContext _db;
    private readonly IPasswordHasherService _hasher;
    private readonly IDateTimeProvider _clock;
    private readonly ILogger<DbSeeder> _logger;

    public DbSeeder(AppDbContext db, IPasswordHasherService hasher, IDateTimeProvider clock, ILogger<DbSeeder> logger)
    { _db = db; _hasher = hasher; _clock = clock; _logger = logger; }

    public async Task MigrateAndSeedAsync(bool seedDemoData, CancellationToken ct = default)
    {
        if (_db.Database.IsRelational())
        {
            if (_db.Database.GetMigrations().Any())
                await _db.Database.MigrateAsync(ct);
            else
            {
                // No migrations generated yet (fresh clone). Create the schema directly so the app runs;
                // see README → "Database migrations" to switch to migrations.
                _logger.LogWarning("No EF Core migrations found. Using EnsureCreated. Run 'dotnet ef migrations add InitialCreate' for production.");
                await _db.Database.EnsureCreatedAsync(ct);
            }
        }
        else
        {
            await _db.Database.EnsureCreatedAsync(ct);
        }

        if (await _db.Users.IgnoreQueryFilters().AnyAsync(ct)) return;

        var admin = CreateUser("System Admin", "admin@financetracker.local", Roles.Admin);
        _db.Users.Add(admin);

        if (seedDemoData)
        {
            var accountant = CreateUser("Asha Accountant", "accountant@financetracker.local", Roles.Accountant);
            var user = CreateUser("Rahul Sharma", "user@financetracker.local", Roles.User);
            var viewer = CreateUser("Vikram Viewer", "viewer@financetracker.local", Roles.Viewer);
            _db.Users.AddRange(accountant, user, viewer);
            _db.Categories.AddRange(DefaultCategories.CreateFor(accountant.Id));
            SeedFinancialData(user);
            _db.DashboardShares.Add(new DashboardShare { OwnerId = user.Id, ViewerId = viewer.Id, CreatedAt = _clock.UtcNow });
        }

        await _db.SaveChangesAsync(ct);
        _logger.LogInformation("Database seeded. Login with admin@financetracker.local / {Password}", DemoPassword);
    }

    private User CreateUser(string name, string email, string role)
    {
        var u = new User
        {
            FullName = name, Email = email, NormalizedEmail = email.ToUpperInvariant(),
            PasswordHash = _hasher.Hash(DemoPassword), Role = role
        };
        u.Settings = new UserSettings { UserId = u.Id, Currency = "INR" };
        return u;
    }

    private void SeedFinancialData(User user)
    {
        var categories = DefaultCategories.CreateFor(user.Id).ToList();
        _db.Categories.AddRange(categories);
        Category Cat(string name) => categories.First(c => c.Name == name);

        var hdfc = new Account { UserId = user.Id, Name = "HDFC Savings", Type = AccountType.Bank, OpeningBalance = 85000, Color = "#2563EB", Icon = "account_balance" };
        var cash = new Account { UserId = user.Id, Name = "Cash", Type = AccountType.Cash, OpeningBalance = 5000, Color = "#16A34A", Icon = "payments" };
        var card = new Account { UserId = user.Id, Name = "ICICI Credit Card", Type = AccountType.CreditCard, OpeningBalance = 0, CreditLimit = 150000, Color = "#DC2626", Icon = "credit_card" };
        var upi = new Account { UserId = user.Id, Name = "Paytm Wallet", Type = AccountType.Wallet, OpeningBalance = 1200, Color = "#0EA5E9", Icon = "account_balance_wallet" };
        _db.Accounts.AddRange(hdfc, cash, card, upi);

        var rng = new Random(42); // deterministic so screenshots/tests are reproducible
        var today = _clock.Today;
        var firstMonth = new DateOnly(today.Year, today.Month, 1).AddMonths(-5);
        var txs = new List<Transaction>();

        void Add(Account a, Category c, TransactionType type, decimal amount, DateOnly date, string desc) =>
            txs.Add(new Transaction { UserId = user.Id, AccountId = a.Id, CategoryId = c.Id, Type = type, Amount = Math.Round(amount, 2), Date = date, Description = desc });

        for (var m = 0; m < 6; m++)
        {
            var month = firstMonth.AddMonths(m);
            var lastDay = month.Month == today.Month && month.Year == today.Year ? today.Day : DateTime.DaysInMonth(month.Year, month.Month);
            DateOnly Day(int d) => new(month.Year, month.Month, Math.Min(d, lastDay));

            Add(hdfc, Cat("Salary"), TransactionType.Income, 95000, Day(1), "Monthly salary");
            if (m % 2 == 0) Add(hdfc, Cat("Services"), TransactionType.Income, 12000 + rng.Next(0, 8000), Day(15), "Freelance project");
            if (m % 3 == 0) Add(hdfc, Cat("Interest"), TransactionType.Income, 850 + rng.Next(0, 300), Day(28), "Savings interest");

            Add(hdfc, Cat("Rent"), TransactionType.Expense, 25000, Day(3), "House rent");
            Add(hdfc, Cat("Electricity"), TransactionType.Expense, 1400 + rng.Next(0, 900), Day(8), "Electricity bill");
            Add(card, Cat("Internet"), TransactionType.Expense, 999, Day(10), "Broadband");
            Add(upi, Cat("Mobile"), TransactionType.Expense, 299, Day(12), "Mobile recharge");

            for (var i = 0; i < 8; i++)
                Add(i % 2 == 0 ? upi : card, Cat("Groceries"), TransactionType.Expense, 600 + rng.Next(0, 1800), Day(1 + rng.Next(0, 27)), i % 2 == 0 ? "BigBasket order" : "D-Mart groceries");
            for (var i = 0; i < 5; i++)
                Add(card, Cat("Restaurants"), TransactionType.Expense, 400 + rng.Next(0, 1600), Day(1 + rng.Next(0, 27)), new[] { "Swiggy", "Zomato", "Dinner out", "Cafe", "Lunch with team" }[i]);
            for (var i = 0; i < 4; i++)
                Add(i < 2 ? cash : upi, Cat("Fuel"), TransactionType.Expense, 800 + rng.Next(0, 1200), Day(1 + rng.Next(0, 27)), "Petrol");
            Add(upi, Cat("Public Transport"), TransactionType.Expense, 350 + rng.Next(0, 400), Day(20), "Metro card top-up");
            Add(card, Cat("Shopping"), TransactionType.Expense, 1500 + rng.Next(0, 6000), Day(1 + rng.Next(0, 27)), "Amazon order");
            Add(card, Cat("Entertainment"), TransactionType.Expense, 649, Day(5), "Netflix + Spotify");
            if (rng.Next(0, 3) == 0) Add(card, Cat("Health"), TransactionType.Expense, 800 + rng.Next(0, 3000), Day(1 + rng.Next(0, 27)), "Pharmacy");
            if (m % 2 == 1) Add(card, Cat("Software"), TransactionType.Expense, 1650, Day(18), "Cloud hosting");
        }
        _db.Transactions.AddRange(txs);

        var now = today;
        foreach (var (name, amount) in new[] { ("Food & Dining", 12000m), ("Transport", 5000m), ("Shopping", 5000m), ("Utilities", 3500m), ("Entertainment", 1500m) })
            _db.Budgets.Add(new Budget { UserId = user.Id, CategoryId = Cat(name).Id, Amount = amount, Period = BudgetPeriod.Monthly, Year = now.Year, Month = now.Month, AlertThresholdPercent = 80 });
        _db.Budgets.Add(new Budget { UserId = user.Id, CategoryId = Cat("Housing").Id, Amount = 320000, Period = BudgetPeriod.Yearly, Year = now.Year });

        var nextMonth1 = new DateOnly(now.Year, now.Month, 1).AddMonths(1);
        _db.RecurringTransactions.AddRange(
            new RecurringTransaction { UserId = user.Id, AccountId = hdfc.Id, CategoryId = Cat("Salary").Id, Type = TransactionType.Income, Amount = 95000, Description = "Monthly salary", Frequency = RecurrenceFrequency.Monthly, StartDate = nextMonth1, NextRunDate = nextMonth1, AutoCreate = true },
            new RecurringTransaction { UserId = user.Id, AccountId = hdfc.Id, CategoryId = Cat("Rent").Id, Type = TransactionType.Expense, Amount = 25000, Description = "House rent", Frequency = RecurrenceFrequency.Monthly, StartDate = nextMonth1.AddDays(2), NextRunDate = nextMonth1.AddDays(2), AutoCreate = true, ReminderDaysBefore = 3 },
            new RecurringTransaction { UserId = user.Id, AccountId = card.Id, CategoryId = Cat("Internet").Id, Type = TransactionType.Expense, Amount = 999, Description = "Broadband", Frequency = RecurrenceFrequency.Monthly, StartDate = nextMonth1.AddDays(9), NextRunDate = nextMonth1.AddDays(9), AutoCreate = false, ReminderDaysBefore = 2 });

        _db.Notifications.Add(new Notification { UserId = user.Id, Type = NotificationType.System, Title = "Welcome to Finance Tracker", Message = "Your demo data is ready. Explore the dashboard, budgets and reports.", Link = "/dashboard", CreatedAt = _clock.UtcNow });
    }
}
