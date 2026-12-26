using FinanceTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.Application.Common.Interfaces;

/// <summary>
/// Unit of work + query surface. Implemented by the EF Core DbContext in Infrastructure.
/// Trade-off: we skip generic repositories (EF already is one) and keep testability via
/// the InMemory/Sqlite providers.
/// </summary>
public interface IAppDbContext
{
    DbSet<User> Users { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<PasswordResetToken> PasswordResetTokens { get; }
    DbSet<UserSettings> UserSettings { get; }
    DbSet<Account> Accounts { get; }
    DbSet<Category> Categories { get; }
    DbSet<Transaction> Transactions { get; }
    DbSet<Attachment> Attachments { get; }
    DbSet<Budget> Budgets { get; }
    DbSet<RecurringTransaction> RecurringTransactions { get; }
    DbSet<Notification> Notifications { get; }
    DbSet<AuditLog> AuditLogs { get; }
    DbSet<DashboardShare> DashboardShares { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}

/// <summary>The authenticated caller, resolved from the JWT.</summary>
public interface ICurrentUser
{
    Guid UserId { get; }
    string Role { get; }
    string? Email { get; }
    string? IpAddress { get; }
    bool IsAuthenticated { get; }

    /// <summary>
    /// Returns whose data the request operates on. Admin/Accountant may pass another user's id;
    /// everyone else is pinned to their own id.
    /// </summary>
    Guid ResolveOwnerId(Guid? requestedUserId);
}

public interface ITokenService
{
    (string Token, DateTime ExpiresAt) CreateAccessToken(User user);
    /// <summary>Cryptographically random, URL-safe token.</summary>
    string GenerateSecureToken();
    /// <summary>SHA-256 hex hash used to persist refresh/reset tokens.</summary>
    string HashToken(string token);
    TimeSpan RefreshTokenLifetime { get; }
}

public interface IPasswordHasherService
{
    string Hash(string password);
    bool Verify(string hash, string password);
}

public interface IEmailSender
{
    Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default);
}

public interface IFileStorage
{
    Task<string> SaveAsync(Stream content, string fileName, CancellationToken ct = default);
    Task<Stream> OpenReadAsync(string storageKey, CancellationToken ct = default);
    Task DeleteAsync(string storageKey, CancellationToken ct = default);
}

public interface IDateTimeProvider
{
    DateTime UtcNow { get; }
    DateOnly Today { get; }
}
