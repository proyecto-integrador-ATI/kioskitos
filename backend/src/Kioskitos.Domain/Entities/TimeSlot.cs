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
        // UTC only, so slots can be compared with each other without guessing time zones.
        if (startsAt.Kind != DateTimeKind.Utc || endsAt.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException("The slot dates must be in UTC.");
        }

        if (endsAt <= startsAt)
        {
            throw new ArgumentException("The slot must end after it starts.", nameof(endsAt));
        }

        if (isAllDay && (!IsMidnight(startsAt) || !IsMidnight(endsAt)))
        {
            throw new ArgumentException("All-day slots start and end at 00:00 UTC.");
        }

        StartsAt = startsAt;
        EndsAt = endsAt;
        IsAllDay = isAllDay;
    }

    /// <summary>Whether the slot overlaps [from, to): a slot that only touches an edge does not.</summary>
    public bool Overlaps(DateTime from, DateTime to) => StartsAt < to && EndsAt > from;

    private static bool IsMidnight(DateTime value) => value.TimeOfDay == TimeSpan.Zero;
}
