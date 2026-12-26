using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Domain.Common;
using FinanceTracker.Infrastructure.Persistence;
using FinanceTracker.Infrastructure.Persistence.Interceptors;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.UnitTests.Common;

public sealed class FakeClock : IDateTimeProvider
{
    public DateTime UtcNow { get; set; } = new(2026, 3, 15, 10, 0, 0, DateTimeKind.Utc);
    public DateOnly Today => DateOnly.FromDateTime(UtcNow);
}

public sealed class FakeCurrentUser : ICurrentUser
{
    public Guid UserId { get; set; } = Guid.NewGuid();
    public string Role { get; set; } = Roles.User;
    public string? Email { get; set; } = "test@example.com";
    public string? IpAddress => "127.0.0.1";
    public bool IsAuthenticated => true;

    public Guid ResolveOwnerId(Guid? requested)
    {
        if (requested is null || requested == UserId) return UserId;
        if (Roles.CanAccessAllData(Role)) return requested.Value;
        throw new ForbiddenException();
    }
}

public static class TestDb
{
    /// <summary>Fresh, isolated InMemory database wired with the real audit/soft-delete interceptor.</summary>
    public static AppDbContext Create(ICurrentUser user, IDateTimeProvider clock)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .AddInterceptors(new AuditableEntityInterceptor(user, clock))
            .Options;
        return new AppDbContext(options);
    }
}
