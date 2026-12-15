using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Kioskitos.Application.Events;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Auth;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Kioskitos.API.Tests;

public sealed class DeleteEventEndpointTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    private static readonly DateTime Start = new(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);

    private readonly User _user = new("google-sub", "user@example.com", "Test User");

    private readonly InMemoryCalendarEventRepository _events = new();
    private readonly InMemoryConnectionRepository _connections = new();
    private readonly FakeGoogleCalendarEventDeleter _google = new();

    [Fact]
    public async Task Delete_WithoutJwt_ReturnsUnauthorized()
    {
        var response = await factory.CreateClient().DeleteAsync($"/api/events/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Delete_OwnSyncedEvent_ReturnsNoContentAndDeletesIt()
    {
        _connections.Connect(_user.Id);
        var calendarEvent = SavedSyncedEvent(_user.Id);

        var response = await CreateClient().DeleteAsync($"/api/events/{calendarEvent.Id}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Single(_google.Calls);
        Assert.Empty(_events.Saved);
    }

    [Fact]
    public async Task Delete_AnotherUsersEvent_ReturnsNotFound()
    {
        var calendarEvent = SavedSyncedEvent(Guid.NewGuid());

        var response = await CreateClient().DeleteAsync($"/api/events/{calendarEvent.Id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("event_not_found", await ErrorCodeAsync(response));
        Assert.Single(_events.Saved);
    }

    [Theory]
    [InlineData(GoogleEventDeleteStatus.AuthorizationRevoked, HttpStatusCode.Conflict, "google_reconnect_required")]
    [InlineData(GoogleEventDeleteStatus.Unavailable, HttpStatusCode.ServiceUnavailable, "google_unavailable")]
    public async Task Delete_WhenGoogleFails_ReturnsErrorAndKeepsTheEvent(
        GoogleEventDeleteStatus googleStatus, HttpStatusCode expectedStatus, string expectedErrorCode)
    {
        _connections.Connect(_user.Id);
        var calendarEvent = SavedSyncedEvent(_user.Id);
        _google.NextStatus = googleStatus;

        var response = await CreateClient().DeleteAsync($"/api/events/{calendarEvent.Id}");

        Assert.Equal(expectedStatus, response.StatusCode);
        Assert.Equal(expectedErrorCode, await ErrorCodeAsync(response));
        Assert.Single(_events.Saved);
    }

    private CalendarEvent SavedSyncedEvent(Guid userId)
    {
        var calendarEvent = new CalendarEvent(userId, "Entrega", null, Start, Start.AddHours(1), false, null);
        calendarEvent.MarkSynced("google-id");
        _events.Saved.Add(calendarEvent);
        return calendarEvent;
    }

    private static async Task<string?> ErrorCodeAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString();

    private HttpClient CreateClient()
    {
        var client = factory
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<ICalendarEventRepository>(_events);
                services.AddSingleton<IEventLinkResolver>(new FakeEventLinkResolver());
                services.AddSingleton<IGoogleCalendarConnectionRepository>(_connections);
                services.AddSingleton<IGoogleCalendarEventGateway>(new FakeGoogleCalendarEventGateway());
                services.AddSingleton<IGoogleCalendarEventDeleter>(_google);
                services.AddSingleton<ITokenProtector>(new PrefixTokenProtector());
            }))
            .CreateClient();

        var jwtOptions = factory.Services.GetRequiredService<IOptions<JwtOptions>>();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", new JwtTokenGenerator(jwtOptions).Generate(_user));
        return client;
    }
}
