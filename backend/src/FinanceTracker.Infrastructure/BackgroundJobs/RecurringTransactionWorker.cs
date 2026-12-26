using FinanceTracker.Application.Common.Interfaces;
using FinanceTracker.Application.Features.Recurring;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace FinanceTracker.Infrastructure.BackgroundJobs;

public sealed class SchedulerOptions
{
    public const string SectionName = "Scheduler";
    public bool Enabled { get; set; } = true;
    public int IntervalMinutes { get; set; } = 60;
}

/// <summary>
/// Hosted service that generates due recurring transactions and bill reminders.
/// Trade-off: a BackgroundService is zero-infrastructure; for multiple API instances switch to
/// Hangfire/Quartz with a distributed lock so only one node runs the job. ProcessDueAsync is
/// idempotent per day, so overlapping runs do not duplicate entries.
/// </summary>
public sealed class RecurringTransactionWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<RecurringTransactionWorker> _logger;
    private readonly SchedulerOptions _options;

    public RecurringTransactionWorker(IServiceScopeFactory scopes, ILogger<RecurringTransactionWorker> logger, IOptions<SchedulerOptions> options)
    {
        _scopes = scopes; _logger = logger; _options = options.Value;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_options.Enabled) { _logger.LogInformation("Recurring scheduler disabled."); return; }

        await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken); // let the app finish starting / migrating
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(Math.Max(1, _options.IntervalMinutes)));
        do
        {
            try
            {
                using var scope = _scopes.CreateScope();
                var clock = scope.ServiceProvider.GetRequiredService<IDateTimeProvider>();
                var service = scope.ServiceProvider.GetRequiredService<IRecurringTransactionService>();
                await service.ProcessDueAsync(clock.Today, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Recurring transaction run failed");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
