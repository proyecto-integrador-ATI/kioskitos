using Kioskitos.Application.GoogleCalendar;

namespace Kioskitos.API.Tests;

public sealed class GoogleCalendarStatusServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();

    private readonly InMemoryConnectionRepository _connections = new();
    private readonly FakeGoogleCalendarGateway _google = new();

    [Fact]
    public async Task GetStatus_WithoutConnection_ReturnsNotConnectedWithoutCallingGoogle()
    {
        var result = await Service().GetStatusAsync(UserId, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(GoogleCalendarConnectionStatus.NotConnected, result.Status);
        Assert.Null(result.CalendarId);
        Assert.Null(_google.LastCheckedToken);
    }

    [Fact]
    public async Task GetStatus_WhenTokenAndCalendarWork_ReturnsConnected()
    {
        _connections.Connect(UserId, "calendar-id");

        var result = await Service().GetStatusAsync(UserId, CancellationToken.None);

        Assert.Equal(GoogleCalendarConnectionStatus.Connected, result.Status);
        Assert.Equal("calendar-id", result.CalendarId);
        Assert.Equal("refresh-token", _google.LastCheckedToken);
    }

    [Theory]
    [InlineData(GoogleCalendarCheckStatus.AuthorizationRevoked)]
    [InlineData(GoogleCalendarCheckStatus.CalendarNotFound)]
    public async Task GetStatus_WhenTokenOrCalendarNoLongerWork_ReturnsNeedsReconnect(GoogleCalendarCheckStatus check)
    {
        _connections.Connect(UserId);
        _google.CheckStatus = check;

        var result = await Service().GetStatusAsync(UserId, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(GoogleCalendarConnectionStatus.NeedsReconnect, result.Status);
    }

    [Fact]
    public async Task GetStatus_WhenTokenCannotBeDecrypted_ReturnsNeedsReconnect()
    {
        _connections.Connect(UserId);

        var result = await new GoogleCalendarStatusService(_google, new BrokenTokenProtector(), _connections)
            .GetStatusAsync(UserId, CancellationToken.None);

        Assert.Equal(GoogleCalendarConnectionStatus.NeedsReconnect, result.Status);
        Assert.Null(_google.LastCheckedToken);
    }

    [Fact]
    public async Task GetStatus_WhenGoogleIsUnavailable_ReturnsError()
    {
        _connections.Connect(UserId);
        _google.CheckStatus = GoogleCalendarCheckStatus.Unavailable;

        var result = await Service().GetStatusAsync(UserId, CancellationToken.None);

        Assert.False(result.Succeeded);
        Assert.Equal(GoogleCalendarStatusError.GoogleUnavailable, result.Error);
    }

    private GoogleCalendarStatusService Service() => new(_google, new PrefixTokenProtector(), _connections);
}
