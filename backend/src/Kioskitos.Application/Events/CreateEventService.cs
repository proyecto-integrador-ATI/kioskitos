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
        if (!IsValid(command))
        {
            return CreateEventResult.Failure(CreateEventError.InvalidData);
        }

        var startsAt = command.StartsAt.UtcDateTime;
        var endsAt = command.EndsAt?.UtcDateTime ?? (command.IsAllDay ? startsAt.AddDays(1) : (DateTime?)null);

        if (!AreValidDates(startsAt, endsAt, command.IsAllDay))
        {
            return CreateEventResult.Failure(CreateEventError.InvalidDates);
        }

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
            userId, command.Title, command.Description, startsAt, endsAt!.Value, command.IsAllDay, command.Link);

        // Google is called before the single save so the outcome is stored with the event. If Google
        // fails, the event is kept as pending and can be synced later with SyncEventService.
        await synchronizer.SyncAsync(calendarEvent, linkInfo?.Name, ct);

        await events.AddAsync(calendarEvent, ct);
        await events.SaveChangesAsync(ct);

        return CreateEventResult.Success(calendarEvent.ToDto(linkInfo));
    }

    private static bool IsValid(CreateEventCommand command) =>
        !string.IsNullOrWhiteSpace(command.Title)
        && command.Title.Trim().Length <= CalendarEvent.TitleMaxLength
        && (command.Description is null || command.Description.Trim().Length <= CalendarEvent.DescriptionMaxLength)
        && (command.Link is null
            || (Enum.IsDefined(command.Link.Value.Type) && command.Link.Value.Id != Guid.Empty));

    private static bool AreValidDates(DateTime startsAt, DateTime? endsAt, bool isAllDay) =>
        endsAt is { } end
        && end > startsAt
        && (!isAllDay || (CalendarEvent.IsDateOnly(startsAt) && CalendarEvent.IsDateOnly(end)));
}
