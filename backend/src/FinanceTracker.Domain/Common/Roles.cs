namespace FinanceTracker.Domain.Common;

/// <summary>Role names used in JWT claims and [Authorize] policies.</summary>
public static class Roles
{
    public const string Admin = "Admin";
    public const string Accountant = "Accountant";
    public const string User = "User";
    public const string Viewer = "Viewer";

    public static readonly IReadOnlyList<string> All = new[] { Admin, Accountant, User, Viewer };

    /// <summary>Roles allowed to see/operate on other users' financial data.</summary>
    public static bool CanAccessAllData(string role) => role is Admin or Accountant;
}

/// <summary>Authorization policy names shared by API and tests.</summary>
public static class Policies
{
    public const string AdminOnly = nameof(AdminOnly);
    public const string CanWrite = nameof(CanWrite);
    public const string CanViewReports = nameof(CanViewReports);
}
