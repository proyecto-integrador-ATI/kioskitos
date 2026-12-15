using Kioskitos.Application.Events;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class DeleteEventServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly DateTime Start = new(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);

    private readonly InMemoryCalendarEventRepository _events = new();
    private readonly InMemoryConnectionRepository _connections = new();
    private readonly FakeGoogleCalendarEventDeleter _google = new();

    private DeleteEventService CreateService(ITokenProtector? tokenProtector = null) =>
        new(_events, _connections, tokenProtector ?? new PrefixTokenProtector(), _google);

    /// <summary>A saved event: synced with the given Google id, or pending when it is null.</summary>
    private CalendarEvent SavedEvent(string? googleEventId, Guid? userId = null)
    {
        var calendarEvent = new CalendarEvent(userId ?? UserId, "Entrega", null, Start, Start.AddHours(1), false, null);
        if (googleEventId is not null)
        {
            calendarEvent.MarkSynced(googleEventId);
        }

        _events.Saved.Add(calendarEvent);
        return calendarEvent;
    }

    [Fact]
    public async Task Delete_SyncedEvent_DeletesItInGoogleAndInKioskitos()
    {
        _connections.Connect(UserId, "kioskitos-calendar-id");
        var calendarEvent = SavedEvent("google-id");

        var result = await CreateService().DeleteAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(("refresh-token", "kioskitos-calendar-id", "google-id"), Assert.Single(_google.Calls));
        Assert.Empty(_events.Saved);
        Assert.Equal(1, _events.SaveChangesCalls);
    }

    [Fact]
    public async Task Delete_PendingEvent_DeletesItOnlyInKioskitos()
    {
        var calendarEvent = SavedEvent(googleEventId: null);

        var result = await CreateService().DeleteAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Empty(_google.Calls);
        Assert.Empty(_events.Saved);
    }

    [Theory]
    [InlineData(GoogleEventDeleteStatus.AuthorizationRevoked, DeleteEventError.GoogleReconnectRequired)]
    [InlineData(GoogleEventDeleteStatus.Unavailable, DeleteEventError.GoogleUnavailable)]
    public async Task Delete_WhenGoogleFails_KeepsTheEvent(GoogleEventDeleteStatus googleStatus, DeleteEventError expected)
    {
        _connections.Connect(UserId);
        var calendarEvent = SavedEvent("google-id");
        _google.NextStatus = googleStatus;

        var result = await CreateService().DeleteAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.Equal(expected, result.Error);
        Assert.Contains(calendarEvent, _events.Saved);
        Assert.Equal(0, _events.SaveChangesCalls);
    }

    [Fact]
    public async Task Delete_SyncedEventWithoutConnection_AsksToReconnectAndKeepsIt()
    {
        var calendarEvent = SavedEvent("google-id");

        var result = await CreateService().DeleteAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.Equal(DeleteEventError.GoogleReconnectRequired, result.Error);
        Assert.Empty(_google.Calls);
        Assert.Contains(calendarEvent, _events.Saved);
    }

    [Fact]
    public async Task Delete_WhenStoredTokenIsUnreadable_AsksToReconnectAndKeepsIt()
    {
        _connections.Connect(UserId);
        var calendarEvent = SavedEvent("google-id");

        var result = await CreateService(new UnreadableTokenProtector())
            .DeleteAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.Equal(DeleteEventError.GoogleReconnectRequired, result.Error);
        Assert.Empty(_google.Calls);
        Assert.Contains(calendarEvent, _events.Saved);
    }

    [Fact]
    public async Task Delete_EventOfAnotherUser_ReturnsNotFoundAndKeepsIt()
    {
        var otherUserId = Guid.NewGuid();
        _connections.Connect(otherUserId);
        var calendarEvent = SavedEvent("google-id", otherUserId);

        var result = await CreateService().DeleteAsync(UserId, calendarEvent.Id, CancellationToken.None);

        Assert.Equal(DeleteEventError.EventNotFound, result.Error);
        Assert.Empty(_google.Calls);
        Assert.Contains(calendarEvent, _events.Saved);
    }

    [Fact]
    public async Task Delete_UnknownEvent_ReturnsNotFound()
    {
        var result = await CreateService().DeleteAsync(UserId, Guid.NewGuid(), CancellationToken.None);

        Assert.Equal(DeleteEventError.EventNotFound, result.Error);
    }
}
