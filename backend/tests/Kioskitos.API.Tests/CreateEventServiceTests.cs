using Kioskitos.Application.Events;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class CreateEventServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid OtherUserId = Guid.NewGuid();
    private static readonly DateTimeOffset Start = new(2026, 12, 22, 10, 0, 0, TimeSpan.FromHours(-3));

    private readonly InMemoryCalendarEventRepository _events = new();
    private readonly FakeEventLinkResolver _links = new();
    private readonly InMemoryConnectionRepository _connections = new();
    private readonly FakeGoogleCalendarEventGateway _google = new();

    private CreateEventService CreateService() =>
        new(_events, _links, new GoogleEventSynchronizer(_connections, new PrefixTokenProtector(), _google));

    private static CreateEventCommand Command(
        EventLink? link = null,
        DateTimeOffset? startsAt = null,
        DateTimeOffset? endsAt = null,
        bool isAllDay = false,
        string title = "Entrega") =>
        new(title, "Mandar los archivos finales", startsAt ?? Start, endsAt ?? (startsAt ?? Start).AddHours(1),
            isAllDay, link);

    [Fact]
    public async Task Create_WhenConnected_CreatesInGoogleWithLinkInTitleAndSavesOnce()
    {
        _connections.Connect(UserId, "calendar-1");
        var link = _links.Add(UserId, EventLinkType.Project, "Website");

        var result = await CreateService().CreateAsync(UserId, Command(link), CancellationToken.None);

        Assert.True(result.Succeeded);
        var (refreshToken, data) = Assert.Single(_google.Inserted);
        Assert.Equal("refresh-token", refreshToken);
        Assert.Equal("calendar-1", data.CalendarId);
        Assert.Equal("Entrega · Website", data.Summary);
        Assert.Equal(new DateTime(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc), data.StartsAt);
        Assert.False(data.IsAllDay);

        var saved = Assert.Single(_events.Saved);
        Assert.Equal(1, _events.SaveChangesCalls);
        Assert.Equal(UserId, saved.UserId);
        Assert.Equal(link.Id, saved.ProjectId);
        Assert.Equal(EventSyncStatus.Synced, saved.SyncStatus);
        Assert.Equal(saved.RequestedGoogleEventId, saved.GoogleEventId);

        var dto = result.Event!;
        Assert.Equal("Entrega", dto.Title);
        Assert.Equal(new EventLinkDto(EventLinkType.Project, link.Id, "Website", null), dto.Link);
        Assert.Equal(EventSyncStatus.Synced, dto.SyncStatus);
        Assert.Null(dto.SyncError);
    }

    [Fact]
    public async Task Create_WithoutLink_UsesTitleAsIs()
    {
        _connections.Connect(UserId);

        var result = await CreateService().CreateAsync(UserId, Command(title: "Arreglar la compu"), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal("Arreglar la compu", Assert.Single(_google.Inserted).Data.Summary);
        Assert.Null(result.Event!.Link);
    }

    [Fact]
    public async Task Create_WhenNotConnected_SavesPendingWithoutCallingGoogle()
    {
        var result = await CreateService().CreateAsync(UserId, Command(), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Empty(_google.Inserted);
        var saved = Assert.Single(_events.Saved);
        Assert.Equal(EventSyncStatus.Pending, saved.SyncStatus);
        Assert.Equal(EventSyncError.NotConnected, saved.SyncError);
        Assert.Null(saved.GoogleEventId);
    }

    [Theory]
    [InlineData(GoogleEventInsertStatus.AuthorizationRevoked, EventSyncError.AuthorizationRevoked)]
    [InlineData(GoogleEventInsertStatus.CalendarNotFound, EventSyncError.CalendarNotFound)]
    [InlineData(GoogleEventInsertStatus.Unavailable, EventSyncError.GoogleUnavailable)]
    public async Task Create_WhenGoogleFails_SavesPendingWithReason(
        GoogleEventInsertStatus googleStatus, EventSyncError expectedError)
    {
        _connections.Connect(UserId);
        _google.NextStatus = googleStatus;

        var result = await CreateService().CreateAsync(UserId, Command(), CancellationToken.None);

        Assert.True(result.Succeeded);
        var saved = Assert.Single(_events.Saved);
        Assert.Equal(EventSyncStatus.Pending, saved.SyncStatus);
        Assert.Equal(expectedError, saved.SyncError);
        Assert.Equal(expectedError, result.Event!.SyncError);
    }

    [Fact]
    public async Task Create_LinkedToAnotherUsersEntity_ReturnsLinkNotFound()
    {
        var foreignLink = _links.Add(OtherUserId, EventLinkType.Client, "Foreign");

        var result = await CreateService().CreateAsync(UserId, Command(foreignLink), CancellationToken.None);

        Assert.Equal(CreateEventError.LinkNotFound, result.Error);
        Assert.Empty(_events.Saved);
        Assert.Empty(_google.Inserted);
    }

    [Fact]
    public async Task Create_WhenEndIsBeforeStart_ReturnsInvalidDates()
    {
        var result = await CreateService().CreateAsync(
            UserId, Command(endsAt: Start.AddMinutes(-1)), CancellationToken.None);

        Assert.Equal(CreateEventError.InvalidDates, result.Error);
        Assert.Empty(_events.Saved);
    }

    [Fact]
    public async Task Create_TimedWithoutEnd_ReturnsInvalidDates()
    {
        var command = Command() with { EndsAt = null };

        var result = await CreateService().CreateAsync(UserId, command, CancellationToken.None);

        Assert.Equal(CreateEventError.InvalidDates, result.Error);
    }

    [Fact]
    public async Task Create_AllDayWithoutEnd_LastsOneDay()
    {
        _connections.Connect(UserId);
        var day = new DateTimeOffset(2026, 12, 22, 0, 0, 0, TimeSpan.Zero);
        var command = Command(startsAt: day, isAllDay: true) with { EndsAt = null };

        var result = await CreateService().CreateAsync(UserId, command, CancellationToken.None);

        Assert.True(result.Succeeded);
        var data = Assert.Single(_google.Inserted).Data;
        Assert.True(data.IsAllDay);
        Assert.Equal(day.UtcDateTime, data.StartsAt);
        Assert.Equal(day.UtcDateTime.AddDays(1), data.EndsAt);
    }

    [Fact]
    public async Task Create_AllDayWithTime_ReturnsInvalidDates()
    {
        var result = await CreateService().CreateAsync(UserId, Command(isAllDay: true), CancellationToken.None);

        Assert.Equal(CreateEventError.InvalidDates, result.Error);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Create_WithoutTitle_ReturnsInvalidData(string title)
    {
        var result = await CreateService().CreateAsync(UserId, Command(title: title), CancellationToken.None);

        Assert.Equal(CreateEventError.InvalidData, result.Error);
    }
}
