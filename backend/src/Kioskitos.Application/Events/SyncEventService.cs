using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

public enum SyncEventError
{
    EventNotFound
}

public sealed record SyncEventResult(EventDto? Event, SyncEventError? Error)
{
    public bool Succeeded => Error is null;

    public static SyncEventResult Success(EventDto calendarEvent) => new(calendarEvent, null);
    public static SyncEventResult Failure(SyncEventError error) => new(null, error);
}

/// <summary>Retries creating a pending event in Google Calendar.</summary>
public sealed class SyncEventService(
    ICalendarEventRepository events,
    IEventLinkResolver links,
    GoogleEventSynchronizer synchronizer)
{
    /// <summary>
    /// Succeeds even when Google fails again: the returned event is still pending, with the new
    /// reason. An event that is already synced is returned as it is.
    /// </summary>
    public async Task<SyncEventResult> SyncAsync(Guid userId, Guid eventId, CancellationToken ct)
    {
        var calendarEvent = await events.FindForUpdateAsync(userId, eventId, ct);
        if (calendarEvent is null)
        {
            return SyncEventResult.Failure(SyncEventError.EventNotFound);
        }

        // The linked entity may have been deleted since (the link is then gone) or renamed.
        var linkName = await links.LinkNameAsync(userId, calendarEvent, ct);

        if (calendarEvent.SyncStatus == EventSyncStatus.Synced)
        {
            return SyncEventResult.Success(calendarEvent.ToDto(linkName));
        }

        await synchronizer.SyncAsync(calendarEvent, linkName, ct);
        await events.SaveChangesAsync(ct);

        return SyncEventResult.Success(calendarEvent.ToDto(linkName));
    }
}
