using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;

namespace FinanceTracker.Application.Features.Auth;

/// <summary>Starter categories created for every new user so the app is usable on first login.</summary>
public static class DefaultCategories
{
    private static readonly (string Name, TransactionType Type, string Icon, string Color, string[] Subs)[] Seed =
    {
        ("Salary", TransactionType.Income, "payments", "#16A34A", Array.Empty<string>()),
        ("Business", TransactionType.Income, "storefront", "#0D9488", new[] { "Sales", "Services" }),
        ("Investments", TransactionType.Income, "trending_up", "#2563EB", new[] { "Dividends", "Interest" }),
        ("Other Income", TransactionType.Income, "redeem", "#65A30D", Array.Empty<string>()),
        ("Food & Dining", TransactionType.Expense, "restaurant", "#EA580C", new[] { "Groceries", "Restaurants" }),
        ("Housing", TransactionType.Expense, "home", "#7C3AED", new[] { "Rent", "Maintenance" }),
        ("Transport", TransactionType.Expense, "directions_car", "#0284C7", new[] { "Fuel", "Public Transport" }),
        ("Utilities", TransactionType.Expense, "bolt", "#CA8A04", new[] { "Electricity", "Internet", "Mobile" }),
        ("Shopping", TransactionType.Expense, "shopping_bag", "#DB2777", Array.Empty<string>()),
        ("Health", TransactionType.Expense, "favorite", "#DC2626", Array.Empty<string>()),
        ("Entertainment", TransactionType.Expense, "movie", "#9333EA", Array.Empty<string>()),
        ("Education", TransactionType.Expense, "school", "#4F46E5", Array.Empty<string>()),
        ("Office & Business", TransactionType.Expense, "work", "#475569", new[] { "Software", "Supplies" }),
        ("Taxes", TransactionType.Expense, "receipt_long", "#B91C1C", Array.Empty<string>()),
    };

    public static IEnumerable<Category> CreateFor(Guid userId)
    {
        foreach (var (name, type, icon, color, subs) in Seed)
        {
            var parent = new Category { UserId = userId, Name = name, Type = type, Icon = icon, Color = color };
            yield return parent;
            foreach (var sub in subs)
                yield return new Category { UserId = userId, Name = sub, Type = type, Icon = icon, Color = color, ParentId = parent.Id };
        }
    }
}
