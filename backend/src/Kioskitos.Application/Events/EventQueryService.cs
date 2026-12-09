namespace Kioskitos.Application.Events;

public sealed class EventQueryService(ICalendarEventRepository events, IEventLinkResolver links)
{
    /// <summary>Returns the user's event, or null when it does not exist or belongs to another user.</summary>
    public async Task<EventDto?> GetByIdAsync(Guid userId, Guid eventId, CancellationToken ct)
    {
        var calendarEvent = await events.GetByIdAsync(userId, eventId, ct);

        return calendarEvent is null
            ? null
            : calendarEvent.ToDto(await links.LinkNameAsync(userId, calendarEvent, ct));
    }
}
