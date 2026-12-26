using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Domain.Entities;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.Application.Features.Shares;

public sealed record ShareDto(Guid Id, Guid UserId, string FullName, string Email, DateTime CreatedAt);
public sealed record CreateShareRequest(string ViewerEmail);

public sealed class CreateShareRequestValidator : AbstractValidator<CreateShareRequest>
{
    public CreateShareRequestValidator() => RuleFor(x => x.ViewerEmail).NotEmpty().EmailAddress();
}

public interface IShareService
{
    /// <summary>People I've shared my dashboard with.</summary>
    Task<IReadOnlyList<ShareDto>> GetMySharesAsync(CancellationToken ct);
    /// <summary>Dashboards other people shared with me.</summary>
    Task<IReadOnlyList<ShareDto>> GetSharedWithMeAsync(CancellationToken ct);
    Task<ShareDto> CreateAsync(CreateShareRequest request, CancellationToken ct);
    Task DeleteAsync(Guid id, CancellationToken ct);
}

public sealed class ShareService : IShareService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;
    private readonly IDateTimeProvider _clock;

    public ShareService(IAppDbContext db, ICurrentUser user, IDateTimeProvider clock) { _db = db; _user = user; _clock = clock; }

    public async Task<IReadOnlyList<ShareDto>> GetMySharesAsync(CancellationToken ct) =>
        await _db.DashboardShares.AsNoTracking().Where(s => s.OwnerId == _user.UserId)
            .Select(s => new ShareDto(s.Id, s.ViewerId, s.Viewer!.FullName, s.Viewer.Email, s.CreatedAt)).ToListAsync(ct);

    public async Task<IReadOnlyList<ShareDto>> GetSharedWithMeAsync(CancellationToken ct) =>
        await _db.DashboardShares.AsNoTracking().Where(s => s.ViewerId == _user.UserId)
            .Select(s => new ShareDto(s.Id, s.OwnerId, s.Owner!.FullName, s.Owner.Email, s.CreatedAt)).ToListAsync(ct);

    public async Task<ShareDto> CreateAsync(CreateShareRequest r, CancellationToken ct)
    {
        var normalized = r.ViewerEmail.Trim().ToUpperInvariant();
        var viewer = await _db.Users.FirstOrDefaultAsync(u => u.NormalizedEmail == normalized && u.IsActive, ct)
                     ?? throw new BadRequestException("No active user with that email.");
        if (viewer.Id == _user.UserId) throw new BadRequestException("You cannot share with yourself.");
        if (await _db.DashboardShares.AnyAsync(s => s.OwnerId == _user.UserId && s.ViewerId == viewer.Id, ct))
            throw new ConflictException("Dashboard already shared with this user.");

        var share = new DashboardShare { OwnerId = _user.UserId, ViewerId = viewer.Id, CreatedAt = _clock.UtcNow };
        _db.DashboardShares.Add(share);
        await _db.SaveChangesAsync(ct);
        return new ShareDto(share.Id, viewer.Id, viewer.FullName, viewer.Email, share.CreatedAt);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        // Either side may remove a share.
        var share = await _db.DashboardShares.FirstOrDefaultAsync(s => s.Id == id && (s.OwnerId == _user.UserId || s.ViewerId == _user.UserId), ct)
                    ?? throw new NotFoundException(nameof(DashboardShare), id);
        _db.DashboardShares.Remove(share);
        await _db.SaveChangesAsync(ct);
    }
}
