using System.Security.Claims;
using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Domain.Common;

namespace FinanceTracker.API.Services;

public sealed class CurrentUserService : ICurrentUser
{
    private readonly IHttpContextAccessor _accessor;

    public CurrentUserService(IHttpContextAccessor accessor) => _accessor = accessor;

    private ClaimsPrincipal? Principal => _accessor.HttpContext?.User;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated == true;

    public Guid UserId =>
        Guid.TryParse(Principal?.FindFirstValue("sub"), out var id) ? id : Guid.Empty;

    public string Role => Principal?.FindFirstValue(ClaimTypes.Role) ?? string.Empty;

    public string? Email => Principal?.FindFirstValue("email");

    public string? IpAddress
    {
        get
        {
            var ctx = _accessor.HttpContext;
            if (ctx is null) return null;
            // Honour reverse proxies (nginx/App Gateway). Configure ForwardedHeaders in production instead if preferred.
            var forwarded = ctx.Request.Headers["X-Forwarded-For"].FirstOrDefault();
            return string.IsNullOrWhiteSpace(forwarded)
                ? ctx.Connection.RemoteIpAddress?.ToString()
                : forwarded.Split(',')[0].Trim();
        }
    }

    public Guid ResolveOwnerId(Guid? requestedUserId)
    {
        if (requestedUserId is null || requestedUserId == Guid.Empty || requestedUserId == UserId) return UserId;
        if (Roles.CanAccessAllData(Role)) return requestedUserId.Value;
        throw new ForbiddenException("You can only access your own data.");
    }
}
