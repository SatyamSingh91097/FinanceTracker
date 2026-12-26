using FinanceTracker.Application.Features.Accounts;
using FinanceTracker.Application.Features.Admin;
using FinanceTracker.Application.Features.Auth;
using FinanceTracker.Application.Features.Budgets;
using FinanceTracker.Application.Features.Categories;
using FinanceTracker.Application.Features.Dashboard;
using FinanceTracker.Application.Features.Notifications;
using FinanceTracker.Application.Features.Recurring;
using FinanceTracker.Application.Features.Reports;
using FinanceTracker.Application.Features.Settings;
using FinanceTracker.Application.Features.Shares;
using FinanceTracker.Application.Features.Transactions;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace FinanceTracker.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);

        services.AddScoped<IAuthService, AuthService>();
        services.AddScoped<IAccountService, AccountService>();
        services.AddScoped<ICategoryService, CategoryService>();
        services.AddScoped<ITransactionService, TransactionService>();
        services.AddScoped<IBudgetService, BudgetService>();
        services.AddScoped<IDashboardService, DashboardService>();
        services.AddScoped<IReportService, ReportService>();
        services.AddScoped<IRecurringTransactionService, RecurringTransactionService>();
        services.AddScoped<INotificationService, NotificationService>();
        services.AddScoped<ISettingsService, SettingsService>();
        services.AddScoped<IAdminService, AdminService>();
        services.AddScoped<IShareService, ShareService>();
        return services;
    }
}

/// <summary>Bound from "App" section in appsettings.</summary>
public sealed class AppOptions
{
    public const string SectionName = "App";
    /// <summary>Base URL of the Angular app, used to build e-mail links.</summary>
    public string ClientUrl { get; set; } = "http://localhost:4200";
    public long MaxAttachmentBytes { get; set; } = 5 * 1024 * 1024;
    public string[] AllowedAttachmentTypes { get; set; } =
        { "image/png", "image/jpeg", "image/webp", "application/pdf" };
}
