namespace FinanceTracker.Domain.Common;

/// <summary>Root type for every persisted entity. Guid keys avoid enumeration attacks on ids.</summary>
public abstract class BaseEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();
}

/// <summary>
/// Entity that carries audit columns and supports soft delete.
/// Columns are populated by the AuditableEntityInterceptor, never by hand.
/// </summary>
public abstract class AuditableEntity : BaseEntity
{
    public DateTime CreatedAt { get; set; }
    public Guid? CreatedBy { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public Guid? UpdatedBy { get; set; }
    public bool IsDeleted { get; set; }
    public DateTime? DeletedAt { get; set; }
}

/// <summary>Marks data that belongs to a single user (row-level ownership).</summary>
public interface IOwnedEntity
{
    Guid UserId { get; }
}
