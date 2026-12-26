using FinanceTracker.Application.Common.Models;
using FinanceTracker.Application.Features.Admin;
using FinanceTracker.Application.Features.Auth;
using FinanceTracker.Application.Features.Dashboard;
using FinanceTracker.Application.Features.Notifications;
using FinanceTracker.Application.Features.Recurring;
using FinanceTracker.Application.Features.Reports;
using FinanceTracker.Application.Features.Settings;
using FinanceTracker.Application.Features.Shares;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Domain.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FinanceTracker.API.Controllers;

/// <summary>Dashboard is the one area Viewers can read (via shares).</summary>
public sealed class DashboardController : ApiControllerBase
{
    private readonly IDashboardService _svc;
    private readonly IShareService _shares;
    public DashboardController(IDashboardService svc, IShareService shares) { _svc = svc; _shares = shares; }

    [HttpGet]
    public async Task<ActionResult<DashboardDto>> Get([FromQuery] Guid? ownerId, [FromQuery] DateOnly? from, [FromQuery] DateOnly? to, CancellationToken ct) =>
        Ok(await _svc.GetAsync(ownerId, from, to, ct));

    [HttpGet("shares"), Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<IReadOnlyList<ShareDto>>> MyShares(CancellationToken ct) => Ok(await _shares.GetMySharesAsync(ct));

    [HttpGet("shared-with-me")]
    public async Task<ActionResult<IReadOnlyList<ShareDto>>> SharedWithMe(CancellationToken ct) => Ok(await _shares.GetSharedWithMeAsync(ct));

    [HttpPost("shares"), Authorize(Policy = Policies.CanWrite)]
    public async Task<ActionResult<ShareDto>> Share(CreateShareRequest request, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await _shares.CreateAsync(request, ct));

    [HttpDelete("shares/{id:guid}")]
    public async Task<IActionResult> Unshare(Guid id, CancellationToken ct)
    {
        await _shares.DeleteAsync(id, ct);
        return NoContent();
    }
}

[Authorize(Policy = Policies.CanViewReports)]
public sealed class ReportsController : ApiControllerBase
{
    private readonly IReportService _svc;
    public ReportsController(IReportService svc) => _svc = svc;

    [HttpGet("summary")]
    public async Task<ActionResult<ReportDto>> Summary([FromQuery] DateOnly from, [FromQuery] DateOnly to, [FromQuery] Guid? accountId, [FromQuery] Guid? userId, CancellationToken ct) =>
        Ok(await _svc.GetSummaryAsync(userId, from, to, accountId, ct));

    /// <summary>format = pdf | xlsx</summary>
    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] DateOnly from, [FromQuery] DateOnly to, [FromQuery] string format, [FromQuery] Guid? accountId, [FromQuery] Guid? userId, CancellationToken ct) =>
        FileResult(await _svc.ExportAsync(userId, from, to, accountId, format ?? "pdf", ct));
}

public sealed class NotificationsController : ApiControllerBase
{
    private readonly INotificationService _svc;
    public NotificationsController(INotificationService svc) => _svc = svc;

    [HttpGet]
    public async Task<ActionResult<PagedResult<NotificationDto>>> Get([FromQuery] bool unreadOnly, [FromQuery] int page = 1, [FromQuery] int pageSize = 20, CancellationToken ct = default) =>
        Ok(await _svc.GetAsync(unreadOnly, Math.Max(1, page), Math.Clamp(pageSize, 1, 100), ct));

    [HttpGet("unread-count")]
    public async Task<ActionResult<object>> UnreadCount(CancellationToken ct) => Ok(new { count = await _svc.GetUnreadCountAsync(ct) });

    [HttpPost("{id:guid}/read")]
    public async Task<IActionResult> MarkRead(Guid id, CancellationToken ct) { await _svc.MarkReadAsync(id, ct); return NoContent(); }

    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllRead(CancellationToken ct) { await _svc.MarkAllReadAsync(ct); return NoContent(); }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct) { await _svc.DeleteAsync(id, ct); return NoContent(); }
}

public sealed class SettingsController : ApiControllerBase
{
    private readonly ISettingsService _svc;
    public SettingsController(ISettingsService svc) => _svc = svc;

    [HttpGet]
    public async Task<ActionResult<SettingsDto>> Get(CancellationToken ct) => Ok(await _svc.GetAsync(ct));

    [HttpPut]
    public async Task<ActionResult<SettingsDto>> Update(SettingsDto request, CancellationToken ct) => Ok(await _svc.UpdateAsync(request, ct));

    [HttpPut("profile")]
    public async Task<ActionResult<UserDto>> UpdateProfile(UpdateProfileRequest request, CancellationToken ct) => Ok(await _svc.UpdateProfileAsync(request, ct));

    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword(ChangePasswordRequest request, CancellationToken ct)
    {
        await _svc.ChangePasswordAsync(request, ct);
        return NoContent();
    }
}

[Authorize(Policy = Policies.AdminOnly)]
public sealed class AdminController : ApiControllerBase
{
    private readonly IAdminService _svc;
    private readonly IRecurringTransactionService _recurring;
    private readonly IDateTimeProvider _clock;

    public AdminController(IAdminService svc, IRecurringTransactionService recurring, IDateTimeProvider clock)
    { _svc = svc; _recurring = recurring; _clock = clock; }

    [HttpGet("stats")]
    public async Task<ActionResult<AdminStatsDto>> Stats(CancellationToken ct) => Ok(await _svc.GetStatsAsync(ct));

    [HttpGet("users")]
    public async Task<ActionResult<PagedResult<UserDto>>> Users([FromQuery] AdminUserQuery query, CancellationToken ct) => Ok(await _svc.GetUsersAsync(query, ct));

    [HttpGet("users/{id:guid}")]
    public async Task<ActionResult<UserDto>> GetUser(Guid id, CancellationToken ct) => Ok(await _svc.GetUserAsync(id, ct));

    [HttpPost("users")]
    public async Task<ActionResult<UserDto>> CreateUser(CreateUserRequest request, CancellationToken ct) =>
        StatusCode(StatusCodes.Status201Created, await _svc.CreateUserAsync(request, ct));

    [HttpPut("users/{id:guid}")]
    public async Task<ActionResult<UserDto>> UpdateUser(Guid id, UpdateUserRequest request, CancellationToken ct) => Ok(await _svc.UpdateUserAsync(id, request, ct));

    [HttpPut("users/{id:guid}/role")]
    public async Task<ActionResult<UserDto>> ChangeRole(Guid id, ChangeRoleRequest request, CancellationToken ct) => Ok(await _svc.ChangeRoleAsync(id, request.Role, ct));

    [HttpDelete("users/{id:guid}")]
    public async Task<IActionResult> DeleteUser(Guid id, CancellationToken ct) { await _svc.DeleteUserAsync(id, ct); return NoContent(); }

    [HttpGet("audit-logs")]
    public async Task<ActionResult<PagedResult<AuditLogDto>>> AuditLogs([FromQuery] AuditLogQuery query, CancellationToken ct) => Ok(await _svc.GetAuditLogsAsync(query, ct));

    /// <summary>Runs the recurring scheduler immediately (useful for demos/ops).</summary>
    [HttpPost("jobs/recurring/run")]
    public async Task<ActionResult<ProcessResult>> RunRecurring(CancellationToken ct) => Ok(await _recurring.ProcessDueAsync(_clock.Today, ct));
}

/// <summary>User picker for roles that can work on other users' books.</summary>
[Authorize(Roles = Roles.Admin + "," + Roles.Accountant)]
public sealed class UsersController : ApiControllerBase
{
    private readonly IAdminService _svc;
    public UsersController(IAdminService svc) => _svc = svc;

    [HttpGet("lookup")]
    public async Task<ActionResult<IReadOnlyList<UserLookupDto>>> Lookup([FromQuery] string? search, CancellationToken ct) =>
        Ok(await _svc.LookupAsync(search, ct));
}
