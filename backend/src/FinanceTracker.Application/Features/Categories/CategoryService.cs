using FinanceTracker.Application.Common.Exceptions;
using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Common.Validation;
using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace FinanceTracker.Application.Features.Categories;

public sealed record CategoryDto(Guid Id, string Name, TransactionType Type, string Icon, string Color,
    Guid? ParentId, IReadOnlyList<CategoryDto> Children);

public sealed record UpsertCategoryRequest(string Name, TransactionType Type, string Icon, string Color, Guid? ParentId);

public sealed class UpsertCategoryRequestValidator : AbstractValidator<UpsertCategoryRequest>
{
    public UpsertCategoryRequestValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(60);
        RuleFor(x => x.Type).IsInEnum();
        RuleFor(x => x.Icon).NotEmpty().MaximumLength(50);
        RuleFor(x => x.Color).HexColor();
    }
}

public interface ICategoryService
{
    /// <summary>Returns a two-level tree (parents with children).</summary>
    Task<IReadOnlyList<CategoryDto>> GetTreeAsync(Guid? userId, TransactionType? type, CancellationToken ct);
    Task<CategoryDto> CreateAsync(UpsertCategoryRequest request, Guid? userId, CancellationToken ct);
    Task<CategoryDto> UpdateAsync(Guid id, UpsertCategoryRequest request, CancellationToken ct);
    Task DeleteAsync(Guid id, CancellationToken ct);
}

public sealed class CategoryService : ICategoryService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _user;

    public CategoryService(IAppDbContext db, ICurrentUser user) { _db = db; _user = user; }

    public async Task<IReadOnlyList<CategoryDto>> GetTreeAsync(Guid? userId, TransactionType? type, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(userId);
        var query = _db.Categories.AsNoTracking().Where(c => c.UserId == ownerId);
        if (type.HasValue) query = query.Where(c => c.Type == type);
        var all = await query.OrderBy(c => c.Name).ToListAsync(ct);

        var byParent = all.Where(c => c.ParentId != null).ToLookup(c => c.ParentId!.Value);
        return all.Where(c => c.ParentId == null)
            .Select(p => ToDto(p, byParent[p.Id].Select(ch => ToDto(ch, Array.Empty<CategoryDto>())).ToList()))
            .ToList();
    }

    public async Task<CategoryDto> CreateAsync(UpsertCategoryRequest r, Guid? userId, CancellationToken ct)
    {
        var ownerId = _user.ResolveOwnerId(userId);
        await ValidateParentAsync(r, ownerId, null, ct);
        await EnsureUniqueNameAsync(r, ownerId, null, ct);

        var category = new Category { UserId = ownerId };
        Apply(category, r);
        _db.Categories.Add(category);
        await _db.SaveChangesAsync(ct);
        return ToDto(category, Array.Empty<CategoryDto>());
    }

    public async Task<CategoryDto> UpdateAsync(Guid id, UpsertCategoryRequest r, CancellationToken ct)
    {
        var category = await LoadOwnedAsync(id, ct);
        await ValidateParentAsync(r, category.UserId, id, ct);
        await EnsureUniqueNameAsync(r, category.UserId, id, ct);
        Apply(category, r);
        await _db.SaveChangesAsync(ct);
        return ToDto(category, Array.Empty<CategoryDto>());
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        var category = await LoadOwnedAsync(id, ct);
        if (await _db.Transactions.AnyAsync(t => t.CategoryId == id, ct))
            throw new ConflictException("Category is used by transactions and cannot be deleted.");
        if (await _db.Categories.AnyAsync(c => c.ParentId == id, ct))
            throw new ConflictException("Delete or move the sub-categories first.");
        var budgets = await _db.Budgets.Where(b => b.CategoryId == id).ToListAsync(ct);
        _db.Budgets.RemoveRange(budgets);
        _db.Categories.Remove(category);
        await _db.SaveChangesAsync(ct);
    }

    private async Task<Category> LoadOwnedAsync(Guid id, CancellationToken ct)
    {
        var c = await _db.Categories.FirstOrDefaultAsync(x => x.Id == id, ct) ?? throw new NotFoundException(nameof(Category), id);
        _user.ResolveOwnerId(c.UserId);
        return c;
    }

    private async Task ValidateParentAsync(UpsertCategoryRequest r, Guid ownerId, Guid? selfId, CancellationToken ct)
    {
        if (r.ParentId is null) return;
        if (r.ParentId == selfId) throw new BadRequestException("A category cannot be its own parent.");
        var parent = await _db.Categories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == r.ParentId && c.UserId == ownerId, ct)
                     ?? throw new BadRequestException("Parent category not found.");
        if (parent.ParentId is not null) throw new BadRequestException("Only two levels of categories are supported.");
        if (parent.Type != r.Type) throw new BadRequestException("Sub-category type must match its parent.");
        if (selfId.HasValue && await _db.Categories.AnyAsync(c => c.ParentId == selfId, ct))
            throw new BadRequestException("A category with sub-categories cannot become a sub-category.");
    }

    private async Task EnsureUniqueNameAsync(UpsertCategoryRequest r, Guid ownerId, Guid? selfId, CancellationToken ct)
    {
        var name = r.Name.Trim();
        if (await _db.Categories.AnyAsync(c => c.UserId == ownerId && c.Name == name && c.Type == r.Type
                                               && c.ParentId == r.ParentId && c.Id != selfId, ct))
            throw new ConflictException($"Category '{name}' already exists.");
    }

    private static void Apply(Category c, UpsertCategoryRequest r)
    {
        c.Name = r.Name.Trim(); c.Type = r.Type; c.Icon = r.Icon; c.Color = r.Color; c.ParentId = r.ParentId;
    }

    private static CategoryDto ToDto(Category c, IReadOnlyList<CategoryDto> children) =>
        new(c.Id, c.Name, c.Type, c.Icon, c.Color, c.ParentId, children);
}
