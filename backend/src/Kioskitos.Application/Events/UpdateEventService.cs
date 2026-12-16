using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

/// <summary>
/// New data of an event; it replaces all of it, so a null link removes the current one. The dates
/// follow the rules of <see cref="CreateEventCommand"/>.
/// </summary>
public sealed record UpdateEventCommand(
    string Title,
    string? Description,
    DateTimeOffset StartsAt,
    DateTimeOffset? EndsAt,
    bool IsAllDay,
    bool IsDone,
    EventLink? Link);

public enum UpdateEventError
{
    EventNotFound,
    InvalidData,
    InvalidDates,
    LinkNotFound,

    /// <summary>Another request changed the event after it was read; nothing was saved.</summary>
    Conflict
}

public sealed record UpdateEventResult(EventDto? Event, UpdateEventError? Error)
{
    public bool Succeeded => Error is null;

    public static UpdateEventResult Success(EventDto calendarEvent) => new(calendarEvent, null);
    public static UpdateEventResult Failure(UpdateEventError error) => new(null, error);
}

public sealed class UpdateEventService(
    ICalendarEventRepository events,
    IEventLinkResolver links,
    GoogleEventSynchronizer synchronizer)
{
    /// <summary>
    /// Saves the changes and brings them to Google Calendar. Succeeds even when Google fails: the
    /// returned event is then pending, with the reason, and can be retried with SyncEventService.
    /// </summary>
    public async Task<UpdateEventResult> UpdateAsync(
        Guid userId, Guid eventId, UpdateEventCommand command, CancellationToken ct)
    {
        if (!EventRules.IsValidData(command.Title, command.Description, command.Link))
        {
            return UpdateEventResult.Failure(UpdateEventError.InvalidData);
        }

        var dates = EventRules.ToUtcDates(command.StartsAt, command.EndsAt, command.IsAllDay);
        if (dates is null)
        {
            return UpdateEventResult.Failure(UpdateEventError.InvalidDates);
        }

        var (startsAt, endsAt) = dates.Value;

        // Another user's event is reported as not found.
        var calendarEvent = await events.FindForUpdateAsync(userId, eventId, ct);
        if (calendarEvent is null)
        {
            return UpdateEventResult.Failure(UpdateEventError.EventNotFound);
        }

        EventLinkInfo? linkInfo = null;
        if (command.Link is { } link)
        {
            // Only finds the user's entities: linking another user's project is reported as not found.
            linkInfo = await links.ResolveAsync(userId, link, ct);
            if (linkInfo is null)
            {
                return UpdateEventResult.Failure(UpdateEventError.LinkNotFound);
            }
        }

        calendarEvent.Update(
            command.Title, command.Description, startsAt, endsAt, command.IsAllDay, command.IsDone, command.Link);

        // As when creating: Google first, then a single save with the outcome. The edit is kept even
        // when Google fails; the event is then pending until a retry reaches Google.
        await synchronizer.SyncAsync(calendarEvent, linkInfo?.Name, ct);

        // A concurrent edit saved first. Google may already show this version; the user reloads,
        // and their next save brings Google in line again.
        return await events.TrySaveChangesAsync(ct)
            ? UpdateEventResult.Success(calendarEvent.ToDto(linkInfo))
            : UpdateEventResult.Failure(UpdateEventError.Conflict);
    }

    /// <summary>Marks the event as done or not. Google is not called: it has no such state.</summary>
    public async Task<UpdateEventResult> SetDoneAsync(Guid userId, Guid eventId, bool isDone, CancellationToken ct)
    {
        var calendarEvent = await events.FindForUpdateAsync(userId, eventId, ct);
        if (calendarEvent is null)
        {
            return UpdateEventResult.Failure(UpdateEventError.EventNotFound);
        }

        calendarEvent.SetDone(isDone);

        if (!await events.TrySaveChangesAsync(ct))
        {
            return UpdateEventResult.Failure(UpdateEventError.Conflict);
        }

        return UpdateEventResult.Success(calendarEvent.ToDto(await links.LinkOfAsync(userId, calendarEvent, ct)));
    }
}
