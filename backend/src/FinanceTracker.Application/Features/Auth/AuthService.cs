using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Domain.Common;
using FinanceTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FinanceTracker.Application.Features.Auth;

public interface IAuthService
{
    Task<AuthResponse> RegisterAsync(RegisterRequest request, CancellationToken ct);
    Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken ct);
    Task<AuthResponse> RefreshAsync(string refreshToken, CancellationToken ct);
    Task LogoutAsync(string refreshToken, CancellationToken ct);
    Task ForgotPasswordAsync(string email, CancellationToken ct);
    Task ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct);
    Task<UserDto> GetCurrentUserAsync(CancellationToken ct);
}

public sealed class AuthService : IAuthService
{
    private const int MaxFailedAttempts = 5;
    private static readonly TimeSpan LockoutDuration = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan ResetTokenLifetime = TimeSpan.FromHours(1);

    private readonly IAppDbContext _db;
    private readonly ITokenService _tokens;
    private readonly IPasswordHasherService _hasher;
    private readonly IEmailSender _email;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;
    private readonly AppOptions _options;
    private readonly ILogger<AuthService> _logger;

    public AuthService(IAppDbContext db, ITokenService tokens, IPasswordHasherService hasher, IEmailSender email,
        ICurrentUser currentUser, IDateTimeProvider clock, IOptions<AppOptions> options, ILogger<AuthService> logger)
    {
        _db = db; _tokens = tokens; _hasher = hasher; _email = email;
        _currentUser = currentUser; _clock = clock; _options = options.Value; _logger = logger;
    }

    public async Task<AuthResponse> RegisterAsync(RegisterRequest request, CancellationToken ct)
    {
        var normalized = request.Email.Trim().ToUpperInvariant();
        if (await _db.Users.AnyAsync(u => u.NormalizedEmail == normalized, ct))
            throw new ConflictException("An account with this email already exists.");

        var user = new User
        {
            FullName = request.FullName.Trim(),
            Email = request.Email.Trim(),
            NormalizedEmail = normalized,
            PasswordHash = _hasher.Hash(request.Password),
            Role = Roles.User,
        };
        user.Settings = new UserSettings { UserId = user.Id };

        _db.Users.Add(user);
        _db.Categories.AddRange(DefaultCategories.CreateFor(user.Id));
        var response = IssueTokens(user);
        await _db.SaveChangesAsync(ct);
        return response with { User = user.ToDto() }; // re-map so audit columns (CreatedAt) are populated
    }

    public async Task<AuthResponse> LoginAsync(LoginRequest request, CancellationToken ct)
    {
        var normalized = request.Email.Trim().ToUpperInvariant();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == normalized, ct);

        // Same message for unknown user / wrong password to avoid user enumeration.
        if (user is null || !user.IsActive) throw new UnauthorizedException();

        if (user.LockoutEndsAt > _clock.UtcNow)
            throw new UnauthorizedException("Account temporarily locked due to failed login attempts. Try again later.");

        if (!_hasher.Verify(user.PasswordHash, request.Password))
        {
            user.FailedLoginCount++;
            if (user.FailedLoginCount >= MaxFailedAttempts)
            {
                user.LockoutEndsAt = _clock.UtcNow.Add(LockoutDuration);
                user.FailedLoginCount = 0;
            }
            await _db.SaveChangesAsync(ct);
            throw new UnauthorizedException();
        }

        user.FailedLoginCount = 0;
        user.LockoutEndsAt = null;
        user.LastLoginAt = _clock.UtcNow;
        _db.AuditLogs.Add(new AuditLog
        {
            UserId = user.Id, UserEmail = user.Email, Action = "Login", EntityName = nameof(User),
            EntityId = user.Id.ToString(), IpAddress = _currentUser.IpAddress, Timestamp = _clock.UtcNow
        });

        var response = IssueTokens(user);
        await _db.SaveChangesAsync(ct);
        return response;
    }

    public async Task<AuthResponse> RefreshAsync(string refreshToken, CancellationToken ct)
    {
        var hash = _tokens.HashToken(refreshToken);
        var stored = await _db.RefreshTokens.Include(t => t.User)
            .FirstOrDefaultAsync(t => t.TokenHash == hash, ct);

        if (stored?.User is null) throw new UnauthorizedException("Invalid refresh token.");

        if (stored.RevokedAt is not null)
        {
            // A revoked token being replayed means it was likely stolen: kill the whole family.
            _logger.LogWarning("Refresh token reuse detected for user {UserId}", stored.UserId);
            await RevokeAllAsync(stored.UserId, ct);
            await _db.SaveChangesAsync(ct);
            throw new UnauthorizedException("Invalid refresh token.");
        }

        if (!stored.IsActive(_clock.UtcNow) || !stored.User.IsActive)
            throw new UnauthorizedException("Refresh token expired.");

        var response = IssueTokens(stored.User);
        stored.RevokedAt = _clock.UtcNow;
        stored.ReplacedByTokenHash = _tokens.HashToken(response.RefreshToken);
        await _db.SaveChangesAsync(ct);
        return response;
    }

    public async Task LogoutAsync(string refreshToken, CancellationToken ct)
    {
        var hash = _tokens.HashToken(refreshToken);
        var stored = await _db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (stored is { RevokedAt: null })
        {
            stored.RevokedAt = _clock.UtcNow;
            await _db.SaveChangesAsync(ct);
        }
    }

    public async Task ForgotPasswordAsync(string email, CancellationToken ct)
    {
        var normalized = email.Trim().ToUpperInvariant();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == normalized && u.IsActive, ct);
        if (user is null) return; // Silent: never reveal whether an email is registered.

        var raw = _tokens.GenerateSecureToken();
        _db.PasswordResetTokens.Add(new PasswordResetToken
        {
            UserId = user.Id, TokenHash = _tokens.HashToken(raw), ExpiresAt = _clock.UtcNow.Add(ResetTokenLifetime)
        });
        await _db.SaveChangesAsync(ct);

        var link = $"{_options.ClientUrl.TrimEnd('/')}/auth/reset-password?email={Uri.EscapeDataString(user.Email)}&token={Uri.EscapeDataString(raw)}";
        await _email.SendAsync(user.Email, "Reset your Finance Tracker password",
            $"<p>Hi {System.Net.WebUtility.HtmlEncode(user.FullName)},</p>" +
            $"<p>Click the link below to reset your password. It expires in 1 hour.</p>" +
            $"<p><a href=\"{link}\">Reset password</a></p><p>If you didn't request this, ignore this email.</p>", ct);
    }

    public async Task ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct)
    {
        var normalized = request.Email.Trim().ToUpperInvariant();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == normalized, ct)
                   ?? throw new BadRequestException("Invalid or expired reset link.");

        var hash = _tokens.HashToken(request.Token);
        var now = _clock.UtcNow;
        var token = await _db.PasswordResetTokens.FirstOrDefaultAsync(
            t => t.UserId == user.Id && t.TokenHash == hash && t.UsedAt == null && t.ExpiresAt > now, ct)
            ?? throw new BadRequestException("Invalid or expired reset link.");

        token.UsedAt = now;
        user.PasswordHash = _hasher.Hash(request.NewPassword);
        user.FailedLoginCount = 0;
        user.LockoutEndsAt = null;
        await RevokeAllAsync(user.Id, ct); // force re-login everywhere
        await _db.SaveChangesAsync(ct);
    }

    public async Task<UserDto> GetCurrentUserAsync(CancellationToken ct)
    {
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == _currentUser.UserId, ct)
                   ?? throw new NotFoundException(nameof(User), _currentUser.UserId);
        return user.ToDto();
    }

    private AuthResponse IssueTokens(User user)
    {
        var (access, accessExpires) = _tokens.CreateAccessToken(user);
        var raw = _tokens.GenerateSecureToken();
        var refreshExpires = _clock.UtcNow.Add(_tokens.RefreshTokenLifetime);
        _db.RefreshTokens.Add(new RefreshToken
        {
            UserId = user.Id, TokenHash = _tokens.HashToken(raw), CreatedAt = _clock.UtcNow,
            ExpiresAt = refreshExpires, CreatedByIp = _currentUser.IpAddress
        });
        return new AuthResponse(access, accessExpires, raw, refreshExpires, user.ToDto());
    }

    private async Task RevokeAllAsync(Guid userId, CancellationToken ct)
    {
        var now = _clock.UtcNow;
        var active = await _db.RefreshTokens.Where(t => t.UserId == userId && t.RevokedAt == null).ToListAsync(ct);
        foreach (var t in active) t.RevokedAt = now;
    }
}

public static class UserMappings
{
    public static UserDto ToDto(this User u) =>
        new(u.Id, u.FullName, u.Email, u.Role, u.IsActive, u.CreatedAt, u.LastLoginAt);
}
