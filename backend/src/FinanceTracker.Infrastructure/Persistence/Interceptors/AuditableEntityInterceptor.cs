using System.Text.Json;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Domain.Common;
using FinanceTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace FinanceTracker.Infrastructure.Persistence.Interceptors;

/// <summary>
/// Single place that (1) stamps audit columns, (2) turns deletes into soft deletes and
/// (3) writes an AuditLog row with old/new values for business entities.
/// </summary>
public sealed class AuditableEntityInterceptor : SaveChangesInterceptor
{
    // Never write these to the audit trail.
    private static readonly HashSet<string> SensitiveProperties = new(StringComparer.OrdinalIgnoreCase)
        { nameof(User.PasswordHash), nameof(User.NormalizedEmail) };

    private static readonly HashSet<Type> AuditedTypes = new()
    {
        typeof(User), typeof(Account), typeof(Category), typeof(Transaction), typeof(Budget),
        typeof(RecurringTransaction), typeof(Attachment), typeof(DashboardShare), typeof(UserSettings)
    };

    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _clock;

    public AuditableEntityInterceptor(ICurrentUser currentUser, IDateTimeProvider clock)
    {
        _currentUser = currentUser;
        _clock = clock;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        if (eventData.Context is not null) Process(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        if (eventData.Context is not null) Process(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    private void Process(DbContext context)
    {
        var now = _clock.UtcNow;
        Guid? userId = _currentUser.IsAuthenticated ? _currentUser.UserId : null;
        var audits = new List<AuditLog>();

        foreach (var entry in context.ChangeTracker.Entries().ToList())
        {
            if (entry.State is EntityState.Detached or EntityState.Unchanged) continue;

            var action = entry.State.ToString();
            if (entry.Entity is AuditableEntity auditable)
            {
                switch (entry.State)
                {
                    case EntityState.Added:
                        auditable.CreatedAt = now;
                        auditable.CreatedBy = userId;
                        break;
                    case EntityState.Modified:
                        auditable.UpdatedAt = now;
                        auditable.UpdatedBy = userId;
                        break;
                    case EntityState.Deleted:
                        entry.State = EntityState.Modified;
                        auditable.IsDeleted = true;
                        auditable.DeletedAt = now;
                        auditable.UpdatedAt = now;
                        auditable.UpdatedBy = userId;
                        action = "Deleted";
                        break;
                }
            }

            if (AuditedTypes.Contains(entry.Entity.GetType()))
                audits.Add(BuildAudit(entry, action, userId, now));
        }

        if (audits.Count > 0) context.Set<AuditLog>().AddRange(audits);
    }

    private AuditLog BuildAudit(EntityEntry entry, string action, Guid? userId, DateTime now)
    {
        var oldValues = new Dictionary<string, object?>();
        var newValues = new Dictionary<string, object?>();

        foreach (var prop in entry.Properties)
        {
            var name = prop.Metadata.Name;
            if (SensitiveProperties.Contains(name)) continue;
            switch (action)
            {
                case "Added":
                    newValues[name] = prop.CurrentValue;
                    break;
                case "Deleted":
                    oldValues[name] = prop.OriginalValue;
                    break;
                default:
                    if (prop.IsModified && !Equals(prop.OriginalValue, prop.CurrentValue))
                    {
                        oldValues[name] = prop.OriginalValue;
                        newValues[name] = prop.CurrentValue;
                    }
                    break;
            }
        }

        var key = entry.Properties.FirstOrDefault(p => p.Metadata.IsPrimaryKey())?.CurrentValue?.ToString();
        return new AuditLog
        {
            UserId = userId,
            UserEmail = _currentUser.Email,
            Action = action,
            EntityName = entry.Entity.GetType().Name,
            EntityId = key,
            OldValues = oldValues.Count == 0 ? null : JsonSerializer.Serialize(oldValues),
            NewValues = newValues.Count == 0 ? null : JsonSerializer.Serialize(newValues),
            IpAddress = _currentUser.IpAddress,
            Timestamp = now
        };
    }
}
