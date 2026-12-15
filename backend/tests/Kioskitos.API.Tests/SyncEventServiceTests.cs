using Kioskitos.Application.Events;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class SyncEventServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly DateTime Start = new(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);

    private readonly InMemoryCalendarEventRepository _events = new();
    private readonly FakeEventLinkResolver _links = new();
    private readonly InMemoryConnectionRepository _connections = new();
    private readonly FakeGoogleCalendarEventGateway _google = new();

    private SyncEventService CreateService() =>
        new(_events, _links, new GoogleEventSynchronizer(_connections, new PrefixTokenProtector(), _google));

    private CalendarEvent SavedPendingEvent(EventLink? link = null, Guid? userId = null)
    {
        var calendarEvent = new CalendarEvent(userId ?? UserId, "Entrega", null, Start, Start.AddHours(1), false, link);
        calendarEvent.MarkPending(EventSyncError.NotConnected);
        _events.Saved.Add(calendarEvent);
        return calendarEvent;
    }

    [Fact]
    public async Task Sync_PendingEventAfterConnecting_CreatesItInGoogle()
    {
        var link = _links.Add(UserId, EventLinkType.Task, "Wireframes");
        var calendarEvent = SavedPendingEvent(link);
        _connections.Connect(UserId);

        var result = await CreateService().SyncAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal("Entrega · Wireframes", Assert.Single(_google.Inserted).Data.Summary);
        Assert.Equal(calendarEvent.RequestedGoogleEventId, Assert.Single(_google.Inserted).Data.EventId);
        Assert.Equal(EventSyncStatus.Synced, calendarEvent.SyncStatus);
        Assert.Equal(EventSyncStatus.Synced, result.Event!.SyncStatus);
        Assert.Equal(1, _events.SaveChangesCalls);
    }

    [Fact]
    public async Task Sync_WhenGoogleFailsAgain_KeepsPendingWithNewReason()
    {
        var calendarEvent = SavedPendingEvent();
        _connections.Connect(UserId);
        _google.NextStatus = GoogleEventInsertStatus.Unavailable;

        var result = await CreateService().SyncAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(EventSyncStatus.Pending, result.Event!.SyncStatus);
        Assert.Equal(EventSyncError.GoogleUnavailable, result.Event.SyncError);
    }

    [Fact]
    public async Task Sync_EventEditedAfterSyncing_UpdatesTheSameGoogleEvent()
    {
        var calendarEvent = SavedPendingEvent();
        calendarEvent.MarkSynced("google-id");
        calendarEvent.Update("Reunión", null, Start, Start.AddHours(2), false, false, null);
        calendarEvent.MarkPending(EventSyncError.GoogleUnavailable);
        _connections.Connect(UserId);

        var result = await CreateService().SyncAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Empty(_google.Inserted);
        var data = Assert.Single(_google.Updated).Data;
        Assert.Equal("google-id", data.EventId);
        Assert.Equal("Reunión", data.Summary);
        Assert.Equal(EventSyncStatus.Synced, result.Event!.SyncStatus);
    }

    [Fact]
    public async Task Sync_AlreadySyncedEvent_DoesNotCallGoogle()
    {
        var calendarEvent = SavedPendingEvent();
        calendarEvent.MarkSynced("google-id");
        _connections.Connect(UserId);

        var result = await CreateService().SyncAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Empty(_google.Inserted);
        Assert.Equal("google-id", result.Event!.GoogleEventId);
    }

    [Fact]
    public async Task Sync_EventOfAnotherUser_ReturnsNotFound()
    {
        var calendarEvent = SavedPendingEvent(userId: Guid.NewGuid());

        var result = await CreateService().SyncAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.Equal(SyncEventError.EventNotFound, result.Error);
        Assert.Empty(_google.Inserted);
    }
}
