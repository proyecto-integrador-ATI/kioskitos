using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

/// <summary>
/// Data of a new event. For all-day events StartsAt and EndsAt carry dates at 00:00 UTC, EndsAt
/// is exclusive and optional (one day by default). Timed events need an EndsAt after StartsAt.
/// </summary>
public sealed record CreateEventCommand(
    string Title,
    string? Description,
    DateTimeOffset StartsAt,
    DateTimeOffset? EndsAt,
    bool IsAllDay,
    EventLink? Link);

public enum CreateEventError
{
    InvalidData,
    InvalidDates,
    LinkNotFound
}

public sealed record CreateEventResult(EventDto? Event, CreateEventError? Error)
{
    public bool Succeeded => Error is null;

    public static CreateEventResult Success(EventDto calendarEvent) => new(calendarEvent, null);
    public static CreateEventResult Failure(CreateEventError error) => new(null, error);
}

public sealed class CreateEventService(
    ICalendarEventRepository events,
    IEventLinkResolver links,
    GoogleEventSynchronizer synchronizer)
{
    public async Task<CreateEventResult> CreateAsync(Guid userId, CreateEventCommand command, CancellationToken ct)
    {
        if (!EventRules.IsValidData(command.Title, command.Description, command.Link))
        {
            return CreateEventResult.Failure(CreateEventError.InvalidData);
        }

        var dates = EventRules.ToUtcDates(command.StartsAt, command.EndsAt, command.IsAllDay);
        if (dates is null)
        {
            return CreateEventResult.Failure(CreateEventError.InvalidDates);
        }

        var (startsAt, endsAt) = dates.Value;

        EventLinkInfo? linkInfo = null;
        if (command.Link is { } link)
        {
            // Only finds the user's entities: one of another user is reported as not found.
            linkInfo = await links.ResolveAsync(userId, link, ct);
            if (linkInfo is null)
            {
                return CreateEventResult.Failure(CreateEventError.LinkNotFound);
            }
        }

        var calendarEvent = new CalendarEvent(
            userId, command.Title, command.Description, startsAt, endsAt, command.IsAllDay, command.Link);

        // Google is called before the single save so the outcome is stored with the event. If Google
        // fails, the event is kept as pending and can be synced later with SyncEventService.
        await synchronizer.SyncAsync(calendarEvent, linkInfo?.Name, ct);

        await events.AddAsync(calendarEvent, ct);
        await events.SaveChangesAsync(ct);

        return CreateEventResult.Success(calendarEvent.ToDto(linkInfo));
    }
}
