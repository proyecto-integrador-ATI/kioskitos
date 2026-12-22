namespace Kioskitos.Domain.Entities;

/// <summary>
/// A span of time in UTC, timed or all-day. Shared by everything placed in the calendar so the
/// date rules live in one place. Immutable: to move something, build a new slot.
/// </summary>
public sealed record TimeSlot
{
    /// <summary>Start in UTC. For all-day slots it is the first day at 00:00 UTC, standing for a date.</summary>
    public DateTime StartsAt { get; }

    /// <summary>
    /// End in UTC, after <see cref="StartsAt"/>. For all-day slots it is the day after the last one
    /// at 00:00 UTC (exclusive), the same convention Google Calendar uses.
    /// </summary>
    public DateTime EndsAt { get; }

    public bool IsAllDay { get; }

    public TimeSlot(DateTime startsAt, DateTime endsAt, bool isAllDay)
    {
        if (FindError(startsAt, endsAt, isAllDay) is { } error)
        {
            throw new ArgumentException(error);
        }

        StartsAt = startsAt;
        EndsAt = endsAt;
        IsAllDay = isAllDay;
    }

    /// <summary>
    /// Whether these dates make a valid slot, so callers can reject bad input without catching
    /// the constructor's exception.
    /// </summary>
    public static bool IsValid(DateTime startsAt, DateTime endsAt, bool isAllDay) =>
        FindError(startsAt, endsAt, isAllDay) is null;

    private static string? FindError(DateTime startsAt, DateTime endsAt, bool isAllDay)
    {
        // UTC only, so slots can be compared with each other without guessing time zones.
        if (startsAt.Kind != DateTimeKind.Utc || endsAt.Kind != DateTimeKind.Utc)
        {
            return "The slot dates must be in UTC.";
        }

        if (endsAt <= startsAt)
        {
            return "The slot must end after it starts.";
        }

        if (isAllDay && (!IsMidnight(startsAt) || !IsMidnight(endsAt)))
        {
            return "All-day slots start and end at 00:00 UTC.";
        }

        return null;
    }

    private static bool IsMidnight(DateTime value) => value.TimeOfDay == TimeSpan.Zero;
}
