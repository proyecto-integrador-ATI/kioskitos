using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

/// <summary>Checks shared by creating and editing an event, so both accept the same data.</summary>
internal static class EventRules
{
    public static bool IsValidData(string? title, string? description, EventLink? link) =>
        !string.IsNullOrWhiteSpace(title)
        && title.Trim().Length <= CalendarEvent.TitleMaxLength
        && (description is null || description.Trim().Length <= CalendarEvent.DescriptionMaxLength)
        && (link is null || (Enum.IsDefined(link.Value.Type) && link.Value.Id != Guid.Empty));

    /// <summary>
    /// The UTC dates to store, or null when they are invalid. An all-day event without an end lasts
    /// one day; a timed one needs an end after its start.
    /// </summary>
    public static (DateTime StartsAt, DateTime EndsAt)? ToUtcDates(
        DateTimeOffset startsAt, DateTimeOffset? endsAt, bool isAllDay)
    {
        var start = startsAt.UtcDateTime;
        var end = endsAt?.UtcDateTime ?? (isAllDay ? start.AddDays(1) : (DateTime?)null);

        return end is { } value
               && value > start
               && (!isAllDay || (CalendarEvent.IsDateOnly(start) && CalendarEvent.IsDateOnly(value)))
            ? (start, value)
            : null;
    }
}
