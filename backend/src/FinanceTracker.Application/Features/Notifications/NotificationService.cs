using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Common.Models;
using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace FinanceTracker.Application.Features.Notifications;

public sealed record NotificationDto(Guid Id, NotificationType Type, string Title, string Message, string? Link, bool IsRead, DateTime CreatedAt);

public interface INotificationService
{
    Task CreateAsync(Guid userId, NotificationType type, string title, string message, string? link, bool sendEmail, CancellationToken ct);
    Task<PagedResult<NotificationDto>> GetAsync(bool unreadOnly, int page, int pageSize, CancellationToken ct);
    Task<int> GetUnreadCountAsync(CancellationToken ct);
    Task MarkReadAsync(Guid id, CancellationToken ct);
    Task MarkAllReadAsync(CancellationToken ct);
    Task DeleteAsync(Guid id, CancellationToken ct);
}

public sealed class NotificationService : INotificationService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;
    private readonly IEmailSender _email;
    private readonly IDateTimeProvider _clock;
    private readonly ILogger<NotificationService> _logger;

    public NotificationService(IAppDbContext db, ICurrentUser user, IEmailSender email, IDateTimeProvider clock, ILogger<NotificationService> logger)
    { _db = db; _user = user; _email = email; _clock = clock; _logger = logger; }

    public async Task CreateAsync(Guid userId, NotificationType type, string title, string message, string? link, bool sendEmail, CancellationToken ct)
    {
        _db.Notifications.Add(new Notification
        {
            UserId = userId, Type = type, Title = title, Message = message, Link = link, CreatedAt = _clock.UtcNow
        });
        await _db.SaveChangesAsync(ct);

        if (!sendEmail) return;
        var target = await _db.Users.AsNoTracking().Where(u => u.Id == userId)
            .Select(u => new { u.Email, u.FullName, Wants = u.Settings == null || u.Settings.EmailNotifications })
            .FirstOrDefaultAsync(ct);
        if (target is null || !target.Wants) return;

        try
        {
            await _email.SendAsync(target.Email, title,
                $"<p>Hi {System.Net.WebUtility.HtmlEncode(target.FullName)},</p><p>{System.Net.WebUtility.HtmlEncode(message)}</p>", ct);
        }
        catch (Exception ex)
        {
            // E-mail is best effort; the in-app notification has already been stored.
            _logger.LogError(ex, "Failed to send notification email to user {UserId}", userId);
        }
    }

    public async Task<PagedResult<NotificationDto>> GetAsync(bool unreadOnly, int page, int pageSize, CancellationToken ct)
    {
        var q = _db.Notifications.AsNoTracking().Where(n => n.UserId == _user.UserId);
        if (unreadOnly) q = q.Where(n => !n.IsRead);
        return await q.OrderByDescending(n => n.CreatedAt)
            .Select(n => new NotificationDto(n.Id, n.Type, n.Title, n.Message, n.Link, n.IsRead, n.CreatedAt))
            .ToPagedResultAsync(page, pageSize, ct);
    }

    public Task<int> GetUnreadCountAsync(CancellationToken ct) =>
        _db.Notifications.CountAsync(n => n.UserId == _user.UserId && !n.IsRead, ct);

    public async Task MarkReadAsync(Guid id, CancellationToken ct)
    {
        var n = await _db.Notifications.FirstOrDefaultAsync(x => x.Id == id && x.UserId == _user.UserId, ct)
                ?? throw new NotFoundException(nameof(Notification), id);
        n.IsRead = true;
        await _db.SaveChangesAsync(ct);
    }

    public async Task MarkAllReadAsync(CancellationToken ct)
    {
        var unread = await _db.Notifications
            .Where(n => n.UserId == _user.UserId && !n.IsRead)
            .ToListAsync(ct);
        foreach (var notification in unread)
            notification.IsRead = true;

        if (unread.Count > 0)
            await _db.SaveChangesAsync(ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        var n = await _db.Notifications.FirstOrDefaultAsync(x => x.Id == id && x.UserId == _user.UserId, ct)
                ?? throw new NotFoundException(nameof(Notification), id);
        _db.Notifications.Remove(n);
        await _db.SaveChangesAsync(ct);
    }
}
