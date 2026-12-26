using FinanceTracker.Domain.Entities;
using FinanceTracker.Domain.Enums;
using FluentAssertions;

namespace FinanceTracker.UnitTests.Recurring;

public sealed class RecurrenceTests
{
    [Theory]
    [InlineData(RecurrenceFrequency.Daily, 1, "2026-01-31", "2026-02-01")]
    [InlineData(RecurrenceFrequency.Weekly, 2, "2026-01-01", "2026-01-15")]
    [InlineData(RecurrenceFrequency.Yearly, 1, "2026-03-10", "2027-03-10")]
    public void CalculateNext_handles_basic_frequencies(RecurrenceFrequency f, int interval, string from, string expected)
    {
        var r = new RecurringTransaction { Frequency = f, Interval = interval, StartDate = DateOnly.Parse(from) };
        r.CalculateNext(DateOnly.Parse(from)).Should().Be(DateOnly.Parse(expected));
    }

    [Fact]
    public void Monthly_schedule_on_31st_clamps_in_short_months_and_returns_to_31st()
    {
        var r = new RecurringTransaction { Frequency = RecurrenceFrequency.Monthly, Interval = 1, StartDate = new DateOnly(2026, 1, 31) };
        var feb = r.CalculateNext(new DateOnly(2026, 1, 31));
        feb.Should().Be(new DateOnly(2026, 2, 28));
        r.CalculateNext(feb).Should().Be(new DateOnly(2026, 3, 31));
    }

    [Fact]
    public void Advance_deactivates_after_end_date()
    {
        var r = new RecurringTransaction
        {
            Frequency = RecurrenceFrequency.Monthly, Interval = 1, StartDate = new DateOnly(2026, 1, 5),
            NextRunDate = new DateOnly(2026, 2, 5), EndDate = new DateOnly(2026, 2, 20), IsActive = true
        };
        r.Advance();
        r.IsActive.Should().BeFalse();
        r.LastRunDate.Should().Be(new DateOnly(2026, 2, 5));
    }
}
