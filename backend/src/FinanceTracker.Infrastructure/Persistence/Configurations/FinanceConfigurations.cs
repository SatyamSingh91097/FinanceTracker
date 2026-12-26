using FinanceTracker.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace FinanceTracker.Infrastructure.Persistence.Configurations;

public sealed class AccountConfiguration : IEntityTypeConfiguration<Account>
{
    public void Configure(EntityTypeBuilder<Account> b)
    {
        b.ToTable("Accounts");
        b.HasQueryFilter(a => !a.IsDeleted);
        b.Property(a => a.Name).HasMaxLength(100).IsRequired();
        b.Property(a => a.Type).HasConversion<string>().HasMaxLength(20);
        b.Property(a => a.Currency).HasMaxLength(3).IsFixedLength();
        b.Property(a => a.Color).HasMaxLength(7);
        b.Property(a => a.Icon).HasMaxLength(50);
        b.HasIndex(a => a.UserId);
        b.HasOne(a => a.User).WithMany().HasForeignKey(a => a.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class CategoryConfiguration : IEntityTypeConfiguration<Category>
{
    public void Configure(EntityTypeBuilder<Category> b)
    {
        b.ToTable("Categories");
        b.HasQueryFilter(c => !c.IsDeleted);
        b.Property(c => c.Name).HasMaxLength(60).IsRequired();
        b.Property(c => c.Type).HasConversion<string>().HasMaxLength(10);
        b.Property(c => c.Icon).HasMaxLength(50);
        b.Property(c => c.Color).HasMaxLength(7);
        b.HasIndex(c => new { c.UserId, c.Type });
        b.HasOne(c => c.Parent).WithMany(c => c.Children).HasForeignKey(c => c.ParentId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(c => c.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class TransactionConfiguration : IEntityTypeConfiguration<Transaction>
{
    public void Configure(EntityTypeBuilder<Transaction> b)
    {
        b.ToTable("Transactions", t => t.HasCheckConstraint("CK_Transactions_Amount_Positive", "[Amount] > 0"));
        b.HasQueryFilter(t => !t.IsDeleted);
        b.Property(t => t.Type).HasConversion<string>().HasMaxLength(10);
        b.Property(t => t.Description).HasMaxLength(200).IsRequired();
        b.Property(t => t.Notes).HasMaxLength(1000);
        b.Ignore(t => t.SignedAmount);
        // Covering index for the most common query: a user's transactions in a date range.
        b.HasIndex(t => new { t.UserId, t.Date }).IncludeProperties(t => new { t.Amount, t.Type, t.CategoryId, t.AccountId });
        b.HasIndex(t => t.AccountId);
        b.HasIndex(t => t.CategoryId);
        b.HasOne(t => t.Account).WithMany(a => a.Transactions).HasForeignKey(t => t.AccountId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(t => t.Category).WithMany().HasForeignKey(t => t.CategoryId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(t => t.RecurringTransaction).WithMany().HasForeignKey(t => t.RecurringTransactionId).OnDelete(DeleteBehavior.SetNull);
        b.HasOne<User>().WithMany().HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class AttachmentConfiguration : IEntityTypeConfiguration<Attachment>
{
    public void Configure(EntityTypeBuilder<Attachment> b)
    {
        b.ToTable("Attachments");
        b.HasQueryFilter(a => !a.IsDeleted);
        b.Property(a => a.FileName).HasMaxLength(255).IsRequired();
        b.Property(a => a.ContentType).HasMaxLength(100).IsRequired();
        b.Property(a => a.StorageKey).HasMaxLength(500).IsRequired();
        b.HasOne(a => a.Transaction).WithMany(t => t.Attachments).HasForeignKey(a => a.TransactionId).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class BudgetConfiguration : IEntityTypeConfiguration<Budget>
{
    public void Configure(EntityTypeBuilder<Budget> b)
    {
        b.ToTable("Budgets", t => t.HasCheckConstraint("CK_Budgets_Month", "[Month] IS NULL OR ([Month] BETWEEN 1 AND 12)"));
        b.HasQueryFilter(x => !x.IsDeleted);
        b.Property(x => x.Period).HasConversion<string>().HasMaxLength(10);
        b.HasIndex(x => new { x.UserId, x.CategoryId, x.Period, x.Year, x.Month }).IsUnique().HasFilter("[IsDeleted] = 0");
        b.HasOne(x => x.Category).WithMany().HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}

public sealed class RecurringTransactionConfiguration : IEntityTypeConfiguration<RecurringTransaction>
{
    public void Configure(EntityTypeBuilder<RecurringTransaction> b)
    {
        b.ToTable("RecurringTransactions");
        b.HasQueryFilter(r => !r.IsDeleted);
        b.Property(r => r.Type).HasConversion<string>().HasMaxLength(10);
        b.Property(r => r.Frequency).HasConversion<string>().HasMaxLength(10);
        b.Property(r => r.Description).HasMaxLength(200).IsRequired();
        b.HasIndex(r => new { r.IsActive, r.NextRunDate });
        b.HasOne(r => r.Account).WithMany().HasForeignKey(r => r.AccountId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne(r => r.Category).WithMany().HasForeignKey(r => r.CategoryId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Restrict);
    }
}
