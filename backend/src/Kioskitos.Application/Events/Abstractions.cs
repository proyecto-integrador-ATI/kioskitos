using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

public interface ICalendarEventRepository
{
    /// <summary>Adds a new event. It is persisted by the next SaveChanges of the unit of work.</summary>
    Task AddAsync(CalendarEvent calendarEvent, CancellationToken ct);

    /// <summary>Returns the event only if it belongs to the user.</summary>
    Task<CalendarEvent?> GetByIdAsync(Guid userId, Guid eventId, CancellationToken ct);

    /// <summary>Like <see cref="GetByIdAsync"/>, but tracked, so its changes are saved by the next SaveChanges.</summary>
    Task<CalendarEvent?> FindForUpdateAsync(Guid userId, Guid eventId, CancellationToken ct);

    /// <summary>Saves every pending change of the unit of work.</summary>
    Task SaveChangesAsync(CancellationToken ct);

    /// <summary>
    /// Like <see cref="SaveChangesAsync"/>, but saves nothing and returns false when another request
    /// changed the event after it was read.
    /// </summary>
    Task<bool> TrySaveChangesAsync(CancellationToken ct);
}

public interface IEventLinkResolver
{
    /// <summary>
    /// Returns the name to show for the linked entity (e.g. "Website / Design" for a stage), or
    /// null when it does not exist, belongs to another user or is a project's generic stage.
    /// </summary>
    Task<string?> ResolveNameAsync(Guid userId, EventLink link, CancellationToken ct);
}
