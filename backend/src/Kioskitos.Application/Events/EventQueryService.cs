using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

/// <summary>Filter of the events list; every part is optional.</summary>
public sealed record EventListQuery(DateTimeOffset? From, DateTimeOffset? To, EventLink? Link, int? Limit);

public enum EventListError
{
    InvalidQuery,
    LinkNotFound
}

public sealed record EventListResult(IReadOnlyList<EventDto>? Events, EventListError? Error)
{
    public bool Succeeded => Error is null;

    public static EventListResult Success(IReadOnlyList<EventDto> events) => new(events, null);
    public static EventListResult Failure(EventListError error) => new(null, error);
}

public sealed class EventQueryService(ICalendarEventRepository events, IEventLinkResolver links)
{
    public const int DefaultLimit = 100;
    public const int MaxLimit = 500;

    /// <summary>Returns the user's event, or null when it does not exist or belongs to another user.</summary>
    public async Task<EventDto?> GetByIdAsync(Guid userId, Guid eventId, CancellationToken ct)
    {
        var calendarEvent = await events.GetByIdAsync(userId, eventId, ct);

        return calendarEvent is null
            ? null
            : calendarEvent.ToDto(await links.LinkOfAsync(userId, calendarEvent, ct));
    }

    /// <summary>The user's events that match the query, ordered by start, with their links resolved.</summary>
    public async Task<EventListResult> ListAsync(Guid userId, EventListQuery query, CancellationToken ct)
    {
        if (!IsValid(query))
        {
            return EventListResult.Failure(EventListError.InvalidQuery);
        }

        // Only the user's entities are found: listing the events of another user's project is a 404.
        if (query.Link is { } link && await links.ResolveAsync(userId, link, ct) is null)
        {
            return EventListResult.Failure(EventListError.LinkNotFound);
        }

        var filter = new EventListFilter(
            query.From?.UtcDateTime, query.To?.UtcDateTime, query.Link, query.Limit ?? DefaultLimit);
        var found = await events.ListAsync(userId, filter, ct);

        // One lookup for all the links of the page, instead of one per event.
        var linkInfos = await links.ResolveAsync(
            userId, found.Select(e => e.Link).OfType<EventLink>().Distinct().ToList(), ct);

        return EventListResult.Success(found
            .Select(e => e.ToDto(e.Link is { } l ? linkInfos.GetValueOrDefault(l) : null))
            .ToList());
    }

    private static bool IsValid(EventListQuery query) =>
        (query.From is null || query.To is null || query.From < query.To)
        && (query.Limit is null or (>= 1 and <= MaxLimit))
        && (query.Link is null || (Enum.IsDefined(query.Link.Value.Type) && query.Link.Value.Id != Guid.Empty));
}
