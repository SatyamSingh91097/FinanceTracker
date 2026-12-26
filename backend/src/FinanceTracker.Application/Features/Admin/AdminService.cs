using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Common.Models;
using FinanceTracker.Application.Common.Validation;
using FinanceTracker.Application.Features.Auth;
using FinanceTracker.Domain.Common;
using FinanceTracker.Domain.Entities;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.Application.Features.Admin;

public sealed record AdminUserQuery : PageQuery
{
    public string? Search { get; init; }
    public string? Role { get; init; }
    public bool? IsActive { get; init; }
}

public sealed record CreateUserRequest(string FullName, string Email, string Password, string Role);
public sealed record UpdateUserRequest(string FullName, string Email, string Role, bool IsActive);
public sealed record ChangeRoleRequest(string Role);

public sealed record AuditLogQuery : PageQuery
{
    public Guid? UserId { get; init; }
    public string? EntityName { get; init; }
    public string? Action { get; init; }
    public DateTime? From { get; init; }
    public DateTime? To { get; init; }
}

public sealed record AuditLogDto(Guid Id, Guid? UserId, string? UserEmail, string Action, string EntityName, string? EntityId,
    string? OldValues, string? NewValues, string? IpAddress, DateTime Timestamp);

public sealed record UserLookupDto(Guid Id, string FullName, string Email, string Role);

public sealed record AdminStatsDto(int TotalUsers, int ActiveUsers, int TransactionsLast30Days, IReadOnlyDictionary<string, int> UsersByRole);

public sealed class CreateUserRequestValidator : AbstractValidator<CreateUserRequest>
{
    public CreateUserRequestValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.Password).StrongPassword();
        RuleFor(x => x.Role).Must(r => Roles.All.Contains(r)).WithMessage("Invalid role.");
    }
}

public sealed class UpdateUserRequestValidator : AbstractValidator<UpdateUserRequest>
{
    public UpdateUserRequestValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.Role).Must(r => Roles.All.Contains(r)).WithMessage("Invalid role.");
    }
}

public sealed class ChangeRoleRequestValidator : AbstractValidator<ChangeRoleRequest>
{
    public ChangeRoleRequestValidator() => RuleFor(x => x.Role).Must(r => Roles.All.Contains(r)).WithMessage("Invalid role.");
}

public interface IAdminService
{
    Task<PagedResult<UserDto>> GetUsersAsync(AdminUserQuery query, CancellationToken ct);
    Task<UserDto> GetUserAsync(Guid id, CancellationToken ct);
    Task<UserDto> CreateUserAsync(CreateUserRequest request, CancellationToken ct);
    Task<UserDto> UpdateUserAsync(Guid id, UpdateUserRequest request, CancellationToken ct);
    Task<UserDto> ChangeRoleAsync(Guid id, string role, CancellationToken ct);
    Task DeleteUserAsync(Guid id, CancellationToken ct);
    Task<PagedResult<AuditLogDto>> GetAuditLogsAsync(AuditLogQuery query, CancellationToken ct);
    Task<AdminStatsDto> GetStatsAsync(CancellationToken ct);
    /// <summary>Lightweight user list for Admin/Accountant "view books of" pickers (excludes Viewers).</summary>
    Task<IReadOnlyList<UserLookupDto>> LookupAsync(string? search, CancellationToken ct);
}

public sealed class AdminService : IAdminService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;
    private readonly IPasswordHasherService _hasher;
    private readonly IDateTimeProvider _clock;

    public AdminService(IAppDbContext db, ICurrentUser user, IPasswordHasherService hasher, IDateTimeProvider clock)
    { _db = db; _user = user; _hasher = hasher; _clock = clock; }

    public async Task<PagedResult<UserDto>> GetUsersAsync(AdminUserQuery q, CancellationToken ct)
    {
        var query = _db.Users.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var term = q.Search.Trim();
            query = query.Where(u => u.FullName.Contains(term) || u.Email.Contains(term));
        }
        if (!string.IsNullOrWhiteSpace(q.Role)) query = query.Where(u => u.Role == q.Role);
        if (q.IsActive.HasValue) query = query.Where(u => u.IsActive == q.IsActive);
        return await query.OrderBy(u => u.FullName)
            .Select(u => new UserDto(u.Id, u.FullName, u.Email, u.Role, u.IsActive, u.CreatedAt, u.LastLoginAt))
            .ToPagedResultAsync(q.Page, q.PageSize, ct);
    }

    public async Task<UserDto> GetUserAsync(Guid id, CancellationToken ct) => (await LoadAsync(id, ct)).ToDto();

    public async Task<UserDto> CreateUserAsync(CreateUserRequest r, CancellationToken ct)
    {
        var normalized = r.Email.Trim().ToUpperInvariant();
        if (await _db.Users.AnyAsync(u => u.NormalizedEmail == normalized, ct))
            throw new ConflictException("An account with this email already exists.");
        var user = new User
        {
            FullName = r.FullName.Trim(), Email = r.Email.Trim(), NormalizedEmail = normalized,
            PasswordHash = _hasher.Hash(r.Password), Role = r.Role
        };
        user.Settings = new UserSettings { UserId = user.Id };
        _db.Users.Add(user);
        if (r.Role != Roles.Viewer) _db.Categories.AddRange(DefaultCategories.CreateFor(user.Id));
        await _db.SaveChangesAsync(ct);
        return user.ToDto();
    }

    public async Task<UserDto> UpdateUserAsync(Guid id, UpdateUserRequest r, CancellationToken ct)
    {
        var user = await LoadAsync(id, ct);
        GuardSelf(id, r.Role, r.IsActive);
        var normalized = r.Email.Trim().ToUpperInvariant();
        if (normalized != user.NormalizedEmail && await _db.Users.AnyAsync(u => u.NormalizedEmail == normalized, ct))
            throw new ConflictException("Email already in use.");
        await EnsureNotLastAdminAsync(user, r.Role, r.IsActive, ct);

        user.FullName = r.FullName.Trim(); user.Email = r.Email.Trim(); user.NormalizedEmail = normalized;
        user.Role = r.Role; user.IsActive = r.IsActive;
        if (!r.IsActive) await RevokeSessionsAsync(id, ct);
        await _db.SaveChangesAsync(ct);
        return user.ToDto();
    }

    public async Task<UserDto> ChangeRoleAsync(Guid id, string role, CancellationToken ct)
    {
        var user = await LoadAsync(id, ct);
        GuardSelf(id, role, true);
        await EnsureNotLastAdminAsync(user, role, user.IsActive, ct);
        user.Role = role;
        await RevokeSessionsAsync(id, ct); // role claim lives in the JWT, so force a fresh token
        await _db.SaveChangesAsync(ct);
        return user.ToDto();
    }

    public async Task DeleteUserAsync(Guid id, CancellationToken ct)
    {
        if (id == _user.UserId) throw new BadRequestException("You cannot delete your own account.");
        var user = await LoadAsync(id, ct);
        await EnsureNotLastAdminAsync(user, Roles.User, false, ct);
        user.IsActive = false;
        await RevokeSessionsAsync(id, ct);
        _db.Users.Remove(user); // soft delete keeps financial history for audit
        await _db.SaveChangesAsync(ct);
    }

    public async Task<PagedResult<AuditLogDto>> GetAuditLogsAsync(AuditLogQuery q, CancellationToken ct)
    {
        var query = _db.AuditLogs.AsNoTracking();
        if (q.UserId.HasValue) query = query.Where(a => a.UserId == q.UserId);
        if (!string.IsNullOrWhiteSpace(q.EntityName)) query = query.Where(a => a.EntityName == q.EntityName);
        if (!string.IsNullOrWhiteSpace(q.Action)) query = query.Where(a => a.Action == q.Action);
        if (q.From.HasValue) query = query.Where(a => a.Timestamp >= q.From);
        if (q.To.HasValue) query = query.Where(a => a.Timestamp <= q.To);
        return await query.OrderByDescending(a => a.Timestamp)
            .Select(a => new AuditLogDto(a.Id, a.UserId, a.UserEmail, a.Action, a.EntityName, a.EntityId, a.OldValues, a.NewValues, a.IpAddress, a.Timestamp))
            .ToPagedResultAsync(q.Page, q.PageSize, ct);
    }

    public async Task<AdminStatsDto> GetStatsAsync(CancellationToken ct)
    {
        var since = DateOnly.FromDateTime(_clock.UtcNow.AddDays(-30));
        var byRole = await _db.Users.GroupBy(u => u.Role).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(x => x.Key, x => x.Count, ct);
        return new AdminStatsDto(
            await _db.Users.CountAsync(ct),
            await _db.Users.CountAsync(u => u.IsActive, ct),
            await _db.Transactions.CountAsync(t => t.Date >= since, ct),
            byRole);
    }

    public async Task<IReadOnlyList<UserLookupDto>> LookupAsync(string? search, CancellationToken ct)
    {
        var q = _db.Users.AsNoTracking().Where(u => u.IsActive && u.Role != Roles.Viewer);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            q = q.Where(u => u.FullName.Contains(term) || u.Email.Contains(term));
        }
        return await q.OrderBy(u => u.FullName).Take(50)
            .Select(u => new UserLookupDto(u.Id, u.FullName, u.Email, u.Role)).ToListAsync(ct);
    }

    private async Task<User> LoadAsync(Guid id, CancellationToken ct) =>
        await _db.Users.FirstOrDefaultAsync(u => u.Id == id, ct) ?? throw new NotFoundException(nameof(User), id);

    private void GuardSelf(Guid id, string newRole, bool isActive)
    {
        if (id != _user.UserId) return;
        if (newRole != Roles.Admin) throw new BadRequestException("You cannot remove your own Admin role.");
        if (!isActive) throw new BadRequestException("You cannot deactivate your own account.");
    }

    private async Task EnsureNotLastAdminAsync(User user, string newRole, bool isActive, CancellationToken ct)
    {
        if (user.Role != Roles.Admin || (newRole == Roles.Admin && isActive)) return;
        var otherAdmins = await _db.Users.CountAsync(u => u.Role == Roles.Admin && u.IsActive && u.Id != user.Id, ct);
        if (otherAdmins == 0) throw new BadRequestException("At least one active Admin is required.");
    }

    private async Task RevokeSessionsAsync(Guid userId, CancellationToken ct)
    {
        var now = _clock.UtcNow;
        var tokens = await _db.RefreshTokens.Where(t => t.UserId == userId && t.RevokedAt == null).ToListAsync(ct);
        foreach (var t in tokens) t.RevokedAt = now;
    }
}
