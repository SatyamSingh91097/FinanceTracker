using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Common.Validation;
using FinanceTracker.Application.Features.Auth;
using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.Application.Features.Settings;

public sealed record SettingsDto(string Currency, ThemePreference Theme, string DateFormat, string Locale, bool EmailNotifications, int DefaultBudgetAlertPercent);
public sealed record UpdateProfileRequest(string FullName);
public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

public sealed class SettingsDtoValidator : AbstractValidator<SettingsDto>
{
    private static readonly string[] DateFormats = { "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd", "dd MMM yyyy" };
    public SettingsDtoValidator()
    {
        RuleFor(x => x.Currency).CurrencyCode();
        RuleFor(x => x.Theme).IsInEnum();
        RuleFor(x => x.DateFormat).Must(f => DateFormats.Contains(f)).WithMessage("Unsupported date format.");
        RuleFor(x => x.Locale).NotEmpty().MaximumLength(10);
        RuleFor(x => x.DefaultBudgetAlertPercent).InclusiveBetween(1, 100);
    }
}

public sealed class UpdateProfileRequestValidator : AbstractValidator<UpdateProfileRequest>
{
    public UpdateProfileRequestValidator() => RuleFor(x => x.FullName).NotEmpty().MaximumLength(100);
}

public sealed class ChangePasswordRequestValidator : AbstractValidator<ChangePasswordRequest>
{
    public ChangePasswordRequestValidator()
    {
        RuleFor(x => x.CurrentPassword).NotEmpty();
        RuleFor(x => x.NewPassword).StrongPassword().NotEqual(x => x.CurrentPassword).WithMessage("New password must differ from the current one.");
    }
}

public interface ISettingsService
{
    Task<SettingsDto> GetAsync(CancellationToken ct);
    Task<SettingsDto> UpdateAsync(SettingsDto request, CancellationToken ct);
    Task<UserDto> UpdateProfileAsync(UpdateProfileRequest request, CancellationToken ct);
    Task ChangePasswordAsync(ChangePasswordRequest request, CancellationToken ct);
}

public sealed class SettingsService : ISettingsService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;
    private readonly IPasswordHasherService _hasher;
    private readonly IDateTimeProvider _clock;

    public SettingsService(IAppDbContext db, ICurrentUser user, IPasswordHasherService hasher, IDateTimeProvider clock)
    { _db = db; _user = user; _hasher = hasher; _clock = clock; }

    public async Task<SettingsDto> GetAsync(CancellationToken ct) => ToDto(await LoadAsync(ct));

    public async Task<SettingsDto> UpdateAsync(SettingsDto r, CancellationToken ct)
    {
        var s = await LoadAsync(ct);
        s.Currency = r.Currency; s.Theme = r.Theme; s.DateFormat = r.DateFormat; s.Locale = r.Locale;
        s.EmailNotifications = r.EmailNotifications; s.DefaultBudgetAlertPercent = r.DefaultBudgetAlertPercent;
        await _db.SaveChangesAsync(ct);
        return ToDto(s);
    }

    public async Task<UserDto> UpdateProfileAsync(UpdateProfileRequest r, CancellationToken ct)
    {
        var user = await _db.Users.FirstAsync(u => u.Id == _user.UserId, ct);
        user.FullName = r.FullName.Trim();
        await _db.SaveChangesAsync(ct);
        return user.ToDto();
    }

    public async Task ChangePasswordAsync(ChangePasswordRequest r, CancellationToken ct)
    {
        var user = await _db.Users.FirstAsync(u => u.Id == _user.UserId, ct);
        if (!_hasher.Verify(user.PasswordHash, r.CurrentPassword))
            throw new RequestValidationException(new Dictionary<string, string[]> { ["currentPassword"] = new[] { "Current password is incorrect." } });
        user.PasswordHash = _hasher.Hash(r.NewPassword);
        // Sign out other sessions; the caller keeps their current access token until expiry.
        var now = _clock.UtcNow;
        await foreach (var t in _db.RefreshTokens.Where(t => t.UserId == user.Id && t.RevokedAt == null).AsAsyncEnumerable().WithCancellation(ct))
            t.RevokedAt = now;
        await _db.SaveChangesAsync(ct);
    }

    private async Task<UserSettings> LoadAsync(CancellationToken ct)
    {
        var s = await _db.UserSettings.FirstOrDefaultAsync(x => x.UserId == _user.UserId, ct);
        if (s is not null) return s;
        s = new UserSettings { UserId = _user.UserId }; // lazily create for users seeded without settings
        _db.UserSettings.Add(s);
        await _db.SaveChangesAsync(ct);
        return s;
    }

    private static SettingsDto ToDto(UserSettings s) =>
        new(s.Currency, s.Theme, s.DateFormat, s.Locale, s.EmailNotifications, s.DefaultBudgetAlertPercent);
}
