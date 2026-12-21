using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

public interface ICalendarEventRepository
{
    /// <summary>Adds a new event. It is persisted by the next SaveChanges of the unit of work.</summary>
    Task AddAsync(CalendarEvent calendarEvent, CancellationToken ct);

    /// <summary>Marks the event for deletion. It is deleted by the next SaveChanges of the unit of work.</summary>
    void Remove(CalendarEvent calendarEvent);

    /// <summary>Returns the event only if it belongs to the user.</summary>
    Task<CalendarEvent?> GetByIdAsync(Guid userId, Guid eventId, CancellationToken ct);

    /// <summary>Like <see cref="GetByIdAsync"/>, but tracked, so its changes are saved by the next SaveChanges.</summary>
    Task<CalendarEvent?> FindForUpdateAsync(Guid userId, Guid eventId, CancellationToken ct);

    /// <summary>
    /// Returns the user's events that match the filter, ordered by start. With a link, the events
    /// of the entities below it are included too (client → projects → stages → tasks).
    /// </summary>
    Task<IReadOnlyList<CalendarEvent>> ListAsync(Guid userId, EventListFilter filter, CancellationToken ct);

    /// <summary>Saves every pending change of the unit of work.</summary>
    Task SaveChangesAsync(CancellationToken ct);

    /// <summary>
    /// Like <see cref="SaveChangesAsync"/>, but saves nothing and returns false when another request
    /// changed the event after it was read.
    /// </summary>
    Task<bool> TrySaveChangesAsync(CancellationToken ct);
}

/// <summary>
/// Events that overlap [From, To) (both optional), optionally linked to an entity or the entities
/// below it, at most <paramref name="Limit"/>. Dates are UTC.
/// </summary>
public sealed record EventListFilter(DateTime? From, DateTime? To, EventLink? Link, int Limit);

/// <summary>
/// What is shown for a linked entity: its name (e.g. "Website / Design" for a stage) and, for
/// projects, stages and tasks, the project, which their pages need in the URL.
/// </summary>
public sealed record EventLinkInfo(string Name, Guid? ProjectId);

public interface IEventLinkResolver
{
    /// <summary>
    /// Resolves the links in one go. A link is left out when its entity does not exist, belongs
    /// to another user or is a project's generic stage.
    /// </summary>
    Task<IReadOnlyDictionary<EventLink, EventLinkInfo>> ResolveAsync(
        Guid userId, IReadOnlyCollection<EventLink> links, CancellationToken ct);
}
