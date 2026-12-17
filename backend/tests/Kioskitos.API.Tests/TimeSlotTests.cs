using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class TimeSlotTests
{
    private static readonly DateTime Start = new(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime Day = new(2026, 12, 22, 0, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Constructor_Timed_KeepsTheDates()
    {
        var slot = new TimeSlot(Start, Start.AddHours(2), false);

        Assert.Equal(Start, slot.StartsAt);
        Assert.Equal(Start.AddHours(2), slot.EndsAt);
        Assert.False(slot.IsAllDay);
    }

    [Fact]
    public void Constructor_AllDayAtMidnight_IsValid()
    {
        var slot = new TimeSlot(Day, Day.AddDays(1), true);

        Assert.True(slot.IsAllDay);
        Assert.Equal(Day.AddDays(1), slot.EndsAt);
    }

    [Fact]
    public void Constructor_AllDaySpanningSeveralDays_IsValid()
    {
        // Three whole days: the end is the fourth day at 00:00 because it is exclusive.
        var slot = new TimeSlot(Day, Day.AddDays(3), true);

        Assert.True(slot.IsAllDay);
        Assert.Equal(Day, slot.StartsAt);
        Assert.Equal(Day.AddDays(3), slot.EndsAt);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-30)]
    public void Constructor_WhenEndIsNotAfterStart_Throws(int minutes)
    {
        Assert.Throws<ArgumentException>(() => new TimeSlot(Start, Start.AddMinutes(minutes), false));
    }

    [Fact]
    public void Constructor_AllDayWithTime_Throws()
    {
        Assert.Throws<ArgumentException>(() => new TimeSlot(Start, Start.AddDays(1), true));
    }

    [Fact]
    public void Constructor_AllDayEndingWithTime_Throws()
    {
        Assert.Throws<ArgumentException>(() => new TimeSlot(Day, Day.AddHours(20), true));
    }

    [Theory]
    [InlineData(DateTimeKind.Local)]
    [InlineData(DateTimeKind.Unspecified)]
    public void Constructor_WithNonUtcDates_Throws(DateTimeKind kind)
    {
        var start = DateTime.SpecifyKind(Start, kind);

        Assert.Throws<ArgumentException>(() => new TimeSlot(start, start.AddHours(1), false));
    }

    [Fact]
    public void Equals_SameDates_AreEqual()
    {
        Assert.Equal(new TimeSlot(Start, Start.AddHours(1), false), new TimeSlot(Start, Start.AddHours(1), false));
        Assert.NotEqual(new TimeSlot(Day, Day.AddDays(1), true), new TimeSlot(Day, Day.AddDays(1).AddHours(1), false));
    }

    [Theory]
    [InlineData(-1, 1, true)]   // window contains the start
    [InlineData(1, 3, true)]    // window inside the slot
    [InlineData(-3, 5, true)]   // window wraps the slot
    [InlineData(2, 4, false)]   // window starts where the slot ends
    [InlineData(-2, 0, false)]  // window ends where the slot starts
    [InlineData(5, 6, false)]   // window after the slot
    public void Overlaps_TreatsTheWindowAsHalfOpen(int fromHours, int toHours, bool expected)
    {
        var slot = new TimeSlot(Start, Start.AddHours(2), false);

        Assert.Equal(expected, slot.Overlaps(Start.AddHours(fromHours), Start.AddHours(toHours)));
    }
}
