using FinanceTracker.Domain.Common;

namespace FinanceTracker.Domain.Entities;

public class User : AuditableEntity
{
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    /// <summary>Upper-cased email, indexed unique for case-insensitive lookups.</summary>
    public string NormalizedEmail { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string Role { get; set; } = Roles.User;
    public bool IsActive { get; set; } = true;
    public DateTime? LastLoginAt { get; set; }
    public int FailedLoginCount { get; set; }
    public DateTime? LockoutEndsAt { get; set; }

    public UserSettings? Settings { get; set; }
    public ICollection<RefreshToken> RefreshTokens { get; set; } = new List<RefreshToken>();
}

public class RefreshToken : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    /// <summary>SHA-256 of the token. The raw token is only ever held by the client.</summary>
    public string TokenHash { get; set; } = string.Empty;
    public DateTime ExpiresAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public string? CreatedByIp { get; set; }
    public DateTime? RevokedAt { get; set; }
    public string? ReplacedByTokenHash { get; set; }

    public bool IsActive(DateTime utcNow) => RevokedAt is null && ExpiresAt > utcNow;
}

public class PasswordResetToken : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public string TokenHash { get; set; } = string.Empty;
    public DateTime ExpiresAt { get; set; }
    public DateTime? UsedAt { get; set; }
}

public class UserSettings : BaseEntity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    /// <summary>ISO 4217 code used for display and new accounts.</summary>
    public string Currency { get; set; } = "INR";
    public Enums.ThemePreference Theme { get; set; } = Enums.ThemePreference.System;
    public string DateFormat { get; set; } = "dd/MM/yyyy";
    public string Locale { get; set; } = "en-IN";
    public bool EmailNotifications { get; set; } = true;
    public int DefaultBudgetAlertPercent { get; set; } = 80;
}
