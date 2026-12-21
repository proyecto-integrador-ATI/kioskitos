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

/// <summary>Retries a pending event: creates it in Google Calendar, or updates it if it was edited after a sync.</summary>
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
        var linkInfo = await links.LinkOfAsync(userId, calendarEvent, ct);

        if (calendarEvent.SyncStatus == EventSyncStatus.Synced)
        {
            return SyncEventResult.Success(calendarEvent.ToDto(linkInfo));
        }

        await synchronizer.SyncAsync(calendarEvent, linkInfo?.Name, ct);

        // A concurrent retry saved first (it may have synced the event): return what it stored.
        if (!await events.TrySaveChangesAsync(ct))
        {
            var current = await events.GetByIdAsync(userId, eventId, ct);
            return current is null
                ? SyncEventResult.Failure(SyncEventError.EventNotFound)
                : SyncEventResult.Success(current.ToDto(linkInfo));
        }

        return SyncEventResult.Success(calendarEvent.ToDto(linkInfo));
    }
}
