using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Common;

internal static class TimeSlotInput
{
    /// <summary>
    /// The slot for dates sent by a client, or null when they are invalid. Offsets are turned into
    /// UTC. An all-day slot without an end lasts one day; a timed one needs an end after its start.
    /// Same rules as the dates of an event.
    /// </summary>
    public static TimeSlot? ToSlot(DateTimeOffset startsAt, DateTimeOffset? endsAt, bool isAllDay)
    {
        var start = startsAt.UtcDateTime;
        var end = endsAt?.UtcDateTime ?? (isAllDay ? start.AddDays(1) : (DateTime?)null);

        return end is { } value && TimeSlot.IsValid(start, value, isAllDay)
            ? new TimeSlot(start, value, isAllDay)
            : null;
    }
}
