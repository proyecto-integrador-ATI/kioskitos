using Kioskitos.Application.Events;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class UpdateEventServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly DateTime Start = new(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);
    private static readonly DateTimeOffset NewStart = new(2026, 12, 23, 10, 0, 0, TimeSpan.FromHours(-3));

    private readonly InMemoryCalendarEventRepository _events = new();
    private readonly FakeEventLinkResolver _links = new();
    private readonly InMemoryConnectionRepository _connections = new();
    private readonly FakeGoogleCalendarEventGateway _google = new();

    private UpdateEventService CreateService() =>
        new(_events, _links, new GoogleEventSynchronizer(_connections, new PrefixTokenProtector(), _google));

    private CalendarEvent SavedEvent(string? googleEventId = "google-id", EventLink? link = null, Guid? userId = null)
    {
        var calendarEvent = new CalendarEvent(userId ?? UserId, "Entrega", "Archivos", Start, Start.AddHours(1), false, link);
        if (googleEventId is null)
        {
            calendarEvent.MarkPending(EventSyncError.NotConnected);
        }
        else
        {
            calendarEvent.MarkSynced(googleEventId);
        }

        _events.Saved.Add(calendarEvent);
        return calendarEvent;
    }

    private static UpdateEventCommand Command(
        EventLink? link = null,
        string title = "Reunión",
        DateTimeOffset? startsAt = null,
        DateTimeOffset? endsAt = null,
        bool isAllDay = false,
        bool isDone = false) =>
        new(title, "Nueva descripción", startsAt ?? NewStart, endsAt ?? (startsAt ?? NewStart).AddHours(2),
            isAllDay, isDone, link);

    [Fact]
    public async Task Update_SyncedEvent_UpdatesItInGoogleAndSavesOnce()
    {
        _connections.Connect(UserId, "calendar-1");
        var calendarEvent = SavedEvent();
        var link = _links.Add(UserId, EventLinkType.Project, "Website");

        var result = await CreateService().UpdateAsync(UserId, calendarEvent.Id, Command(link), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Empty(_google.Inserted);
        var (refreshToken, data) = Assert.Single(_google.Updated);
        Assert.Equal("refresh-token", refreshToken);
        Assert.Equal("calendar-1", data.CalendarId);
        Assert.Equal("google-id", data.EventId);
        Assert.Equal("Reunión · Website", data.Summary);
        Assert.Equal("Nueva descripción", data.Description);
        Assert.Equal(new DateTime(2026, 12, 23, 13, 0, 0, DateTimeKind.Utc), data.StartsAt);
        Assert.Equal(new DateTime(2026, 12, 23, 15, 0, 0, DateTimeKind.Utc), data.EndsAt);

        Assert.Equal(1, _events.SaveChangesCalls);
        Assert.Equal("Reunión", calendarEvent.Title);
        Assert.Equal(link.Id, calendarEvent.ProjectId);
        Assert.Equal(EventSyncStatus.Synced, calendarEvent.SyncStatus);
        Assert.Equal("google-id", calendarEvent.GoogleEventId);
        Assert.Equal(new EventLinkDto(EventLinkType.Project, link.Id, "Website", null), result.Event!.Link);
    }

    [Fact]
    public async Task Update_RemovingTheLink_UnlinksItAndUsesTheTitleAsIs()
    {
        _connections.Connect(UserId);
        var link = _links.Add(UserId, EventLinkType.Task, "Wireframes");
        var calendarEvent = SavedEvent(link: link);

        var result = await CreateService().UpdateAsync(UserId, calendarEvent.Id, Command(), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Null(calendarEvent.Link);
        Assert.Null(result.Event!.Link);
        Assert.Equal("Reunión", Assert.Single(_google.Updated).Data.Summary);
    }

    [Fact]
    public async Task Update_PendingEventNeverSynced_CreatesItInGoogle()
    {
        var calendarEvent = SavedEvent(googleEventId: null);
        _connections.Connect(UserId);

        var result = await CreateService().UpdateAsync(UserId, calendarEvent.Id, Command(), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Empty(_google.Updated);
        Assert.Equal(calendarEvent.RequestedGoogleEventId, Assert.Single(_google.Inserted).Data.EventId);
        Assert.Equal(EventSyncStatus.Synced, result.Event!.SyncStatus);
        Assert.Equal(calendarEvent.RequestedGoogleEventId, result.Event.GoogleEventId);
    }

    [Fact]
    public async Task Update_WhenGoogleFails_SavesTheChangeAsPendingWithTheReason()
    {
        _connections.Connect(UserId);
        var calendarEvent = SavedEvent();
        _google.NextUpdateStatus = GoogleEventUpdateStatus.Unavailable;

        var result = await CreateService().UpdateAsync(UserId, calendarEvent.Id, Command(), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(1, _events.SaveChangesCalls);
        Assert.Equal("Reunión", calendarEvent.Title);
        Assert.Equal(EventSyncStatus.Pending, result.Event!.SyncStatus);
        Assert.Equal(EventSyncError.GoogleUnavailable, result.Event.SyncError);
        // Kept, so the retry updates the same Google event instead of creating a copy.
        Assert.Equal("google-id", result.Event.GoogleEventId);
    }

    [Fact]
    public async Task Update_WhenNotConnected_SavesTheChangeAsPending()
    {
        var calendarEvent = SavedEvent();

        var result = await CreateService().UpdateAsync(UserId, calendarEvent.Id, Command(), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Empty(_google.Updated);
        Assert.Equal(EventSyncStatus.Pending, result.Event!.SyncStatus);
        Assert.Equal(EventSyncError.NotConnected, result.Event.SyncError);
    }

    [Fact]
    public async Task Update_WhenDeletedInGoogle_CreatesItAgainWithANewId()
    {
        _connections.Connect(UserId);
        var calendarEvent = SavedEvent();
        _google.NextUpdateStatus = GoogleEventUpdateStatus.NotFound;

        var result = await CreateService().UpdateAsync(UserId, calendarEvent.Id, Command(), CancellationToken.None);

        Assert.True(result.Succeeded);
        var inserted = Assert.Single(_google.Inserted).Data;
        Assert.NotEqual("google-id", inserted.EventId);
        Assert.NotEqual(calendarEvent.RequestedGoogleEventId, inserted.EventId);
        Assert.Equal("Reunión", inserted.Summary);
        Assert.Equal(EventSyncStatus.Synced, calendarEvent.SyncStatus);
        Assert.Equal(inserted.EventId, calendarEvent.GoogleEventId);
    }

    [Fact]
    public async Task Update_WhenTheCalendarWasDeleted_LeavesItPendingWithCalendarNotFound()
    {
        _connections.Connect(UserId);
        var calendarEvent = SavedEvent();
        _google.NextUpdateStatus = GoogleEventUpdateStatus.NotFound;
        _google.NextStatus = GoogleEventInsertStatus.CalendarNotFound;

        var result = await CreateService().UpdateAsync(UserId, calendarEvent.Id, Command(), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(EventSyncStatus.Pending, result.Event!.SyncStatus);
        Assert.Equal(EventSyncError.CalendarNotFound, result.Event.SyncError);
        Assert.Equal("google-id", result.Event.GoogleEventId);
    }

    [Fact]
    public async Task Update_AllDayWithoutEnd_LastsOneDay()
    {
        _connections.Connect(UserId);
        var calendarEvent = SavedEvent();
        var day = new DateTimeOffset(2026, 12, 24, 0, 0, 0, TimeSpan.Zero);

        var result = await CreateService().UpdateAsync(
            UserId, calendarEvent.Id, Command(isAllDay: true) with { StartsAt = day, EndsAt = null }, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.True(calendarEvent.IsAllDay);
        Assert.Equal(day.UtcDateTime.AddDays(1), calendarEvent.EndsAt);
        Assert.True(Assert.Single(_google.Updated).Data.IsAllDay);
    }

    [Fact]
    public async Task Update_LinkOfAnotherUser_ReturnsLinkNotFoundAndChangesNothing()
    {
        _connections.Connect(UserId);
        var calendarEvent = SavedEvent();
        var foreignLink = _links.Add(Guid.NewGuid(), EventLinkType.Client, "Foreign");

        var result = await CreateService().UpdateAsync(UserId, calendarEvent.Id, Command(foreignLink), CancellationToken.None);

        Assert.Equal(UpdateEventError.LinkNotFound, result.Error);
        Assert.Equal("Entrega", calendarEvent.Title);
        Assert.Empty(_google.Updated);
        Assert.Equal(0, _events.SaveChangesCalls);
    }

    [Fact]
    public async Task Update_EventOfAnotherUser_ReturnsNotFound()
    {
        var calendarEvent = SavedEvent(userId: Guid.NewGuid());

        var result = await CreateService().UpdateAsync(UserId, calendarEvent.Id, Command(), CancellationToken.None);

        Assert.Equal(UpdateEventError.EventNotFound, result.Error);
        Assert.Equal("Entrega", calendarEvent.Title);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-30)]
    public async Task Update_EndNotAfterStart_ReturnsInvalidDates(int minutes)
    {
        var calendarEvent = SavedEvent();

        var result = await CreateService().UpdateAsync(
            UserId, calendarEvent.Id, Command(endsAt: NewStart.AddMinutes(minutes)), CancellationToken.None);

        Assert.Equal(UpdateEventError.InvalidDates, result.Error);
        Assert.Equal(Start, calendarEvent.StartsAt);
    }

    [Fact]
    public async Task Update_AllDayNotAtMidnightUtc_ReturnsInvalidDates()
    {
        var calendarEvent = SavedEvent();

        var result = await CreateService().UpdateAsync(
            UserId, calendarEvent.Id, Command(isAllDay: true), CancellationToken.None);

        Assert.Equal(UpdateEventError.InvalidDates, result.Error);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Update_BlankTitle_ReturnsInvalidData(string title)
    {
        var calendarEvent = SavedEvent();

        var result = await CreateService().UpdateAsync(UserId, calendarEvent.Id, Command(title: title), CancellationToken.None);

        Assert.Equal(UpdateEventError.InvalidData, result.Error);
    }

    [Fact]
    public async Task Update_WithIsDone_MarksItDone()
    {
        _connections.Connect(UserId);
        var calendarEvent = SavedEvent();

        var result = await CreateService().UpdateAsync(
            UserId, calendarEvent.Id, Command(isDone: true), CancellationToken.None);

        Assert.True(result.Event!.IsDone);
    }

    [Fact]
    public async Task SetDone_MarksItDoneWithoutCallingGoogle()
    {
        _connections.Connect(UserId);
        var link = _links.Add(UserId, EventLinkType.Client, "Luna Café");
        var calendarEvent = SavedEvent(link: link);

        var result = await CreateService().SetDoneAsync(UserId, calendarEvent.Id, true, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.True(calendarEvent.IsDone);
        Assert.True(result.Event!.IsDone);
        Assert.Equal("Luna Café", result.Event.Link!.Name);
        Assert.Equal(EventSyncStatus.Synced, result.Event.SyncStatus);
        Assert.Empty(_google.Updated);
        Assert.Empty(_google.Inserted);
        Assert.Equal(1, _events.SaveChangesCalls);

        var undone = await CreateService().SetDoneAsync(UserId, calendarEvent.Id, false, CancellationToken.None);
        Assert.False(undone.Event!.IsDone);
    }

    [Fact]
    public async Task SetDone_EventOfAnotherUser_ReturnsNotFound()
    {
        var calendarEvent = SavedEvent(userId: Guid.NewGuid());

        var result = await CreateService().SetDoneAsync(UserId, calendarEvent.Id, true, CancellationToken.None);

        Assert.Equal(UpdateEventError.EventNotFound, result.Error);
        Assert.False(calendarEvent.IsDone);
    }
}
