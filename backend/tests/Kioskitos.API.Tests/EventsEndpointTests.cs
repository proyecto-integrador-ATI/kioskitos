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

public sealed class EventsEndpointTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    private readonly User _user = new("google-sub", "user@example.com", "Test User");
    private readonly User _otherUser = new("other-sub", "other@example.com", "Other User");

    private readonly InMemoryCalendarEventRepository _events = new();
    private readonly FakeEventLinkResolver _links = new();
    private readonly InMemoryConnectionRepository _connections = new();
    private readonly FakeGoogleCalendarEventGateway _google = new();

    public static TheoryData<string, string> ProtectedRoutes => new()
    {
        { "POST", "/api/events" },
        { "GET", $"/api/events/{Guid.NewGuid()}" },
        { "GET", "/api/events" },
        { "POST", $"/api/events/{Guid.NewGuid()}/sync" },
        { "PUT", $"/api/events/{Guid.NewGuid()}" },
        { "PATCH", $"/api/events/{Guid.NewGuid()}/done" }
    };

    [Theory]
    [MemberData(nameof(ProtectedRoutes))]
    public async Task Endpoints_WithoutJwt_ReturnUnauthorized(string method, string route)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), route) { Content = JsonContent.Create(new { }) };

        var response = await factory.CreateClient().SendAsync(request);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Create_WhenNotConnected_ReturnsCreatedPendingEventAsText()
    {
        var link = _links.Add(_user.Id, EventLinkType.Client, "Luna Café");

        var response = await CreateClient(_user).PostAsJsonAsync("/api/events", new
        {
            title = "Reunión de descubrimiento",
            startsAt = "2026-12-22T10:00:00-03:00",
            endsAt = "2026-12-22T11:00:00-03:00",
            link = new { type = "Client", id = link.Id }
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.NotNull(response.Headers.Location);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Pending", json.GetProperty("syncStatus").GetString());
        Assert.Equal("NotConnected", json.GetProperty("syncError").GetString());
        Assert.Equal("2026-12-22T13:00:00Z", json.GetProperty("startsAt").GetString());
        Assert.Equal("Client", json.GetProperty("link").GetProperty("type").GetString());
        Assert.Equal("Luna Café", json.GetProperty("link").GetProperty("name").GetString());
        Assert.Single(_events.Saved);
    }

    [Fact]
    public async Task Create_WhenConnected_ReturnsSyncedEvent()
    {
        _connections.Connect(_user.Id);

        var response = await CreateClient(_user).PostAsJsonAsync("/api/events", new
        {
            title = "Entrega",
            startsAt = "2026-12-22T00:00:00Z",
            isAllDay = true
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Synced", json.GetProperty("syncStatus").GetString());
        Assert.Equal("2026-12-23T00:00:00Z", json.GetProperty("endsAt").GetString());
        Assert.True(Assert.Single(_google.Inserted).Data.IsAllDay);
    }

    [Fact]
    public async Task Create_LinkedToAnotherUsersEntity_ReturnsNotFound()
    {
        var foreignLink = _links.Add(_otherUser.Id, EventLinkType.Project, "Foreign");

        var response = await CreateClient(_user).PostAsJsonAsync("/api/events", new
        {
            title = "Entrega",
            startsAt = "2026-12-22T10:00:00Z",
            endsAt = "2026-12-22T11:00:00Z",
            link = new { type = "Project", id = foreignLink.Id }
        });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("link_not_found", await ErrorCodeAsync(response));
        Assert.Empty(_events.Saved);
    }

    [Fact]
    public async Task Create_WhenEndIsBeforeStart_ReturnsBadRequest()
    {
        var response = await CreateClient(_user).PostAsJsonAsync("/api/events", new
        {
            title = "Entrega",
            startsAt = "2026-12-22T11:00:00Z",
            endsAt = "2026-12-22T10:00:00Z"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("invalid_dates", await ErrorCodeAsync(response));
    }

    [Fact]
    public async Task Create_WithoutTitle_ReturnsBadRequest()
    {
        var response = await CreateClient(_user).PostAsJsonAsync("/api/events", new
        {
            startsAt = "2026-12-22T10:00:00Z",
            endsAt = "2026-12-22T11:00:00Z"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("{\"type\":\"Project\"}")]
    [InlineData("{\"id\":\"6f1c1f8e-0000-4000-8000-000000000000\"}")]
    [InlineData("{\"type\":\"Unknown\",\"id\":\"6f1c1f8e-0000-4000-8000-000000000000\"}")]
    public async Task Create_WithIncompleteLink_ReturnsBadRequest(string link)
    {
        var body = $"{{\"title\":\"Entrega\",\"startsAt\":\"2026-12-22T10:00:00Z\",\"endsAt\":\"2026-12-22T11:00:00Z\",\"link\":{link}}}";

        var response = await CreateClient(_user).PostAsync(
            "/api/events", new StringContent(body, System.Text.Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty(_events.Saved);
    }

    [Fact]
    public async Task Sync_PendingEvent_ReturnsSyncedEvent()
    {
        var start = new DateTime(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);
        var calendarEvent = new CalendarEvent(_user.Id, "Entrega", null, start, start.AddHours(1), false, null);
        calendarEvent.MarkPending(EventSyncError.NotConnected);
        _events.Saved.Add(calendarEvent);
        _connections.Connect(_user.Id);

        var response = await CreateClient(_user).PostAsync($"/api/events/{calendarEvent.Id}/sync", null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Synced", json.GetProperty("syncStatus").GetString());
    }

    [Fact]
    public async Task Endpoints_OnAnotherUsersEvent_ReturnNotFound()
    {
        var start = new DateTime(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);
        var foreign = new CalendarEvent(_otherUser.Id, "Hidden", null, start, start.AddHours(1), false, null);
        _events.Saved.Add(foreign);
        var client = CreateClient(_user);

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/events/{foreign.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsync($"/api/events/{foreign.Id}/sync", null)).StatusCode);

        var update = await client.PutAsJsonAsync($"/api/events/{foreign.Id}", new
        {
            title = "Mine now",
            startsAt = "2026-12-22T10:00:00Z",
            endsAt = "2026-12-22T11:00:00Z"
        });
        Assert.Equal(HttpStatusCode.NotFound, update.StatusCode);
        Assert.Equal("event_not_found", await ErrorCodeAsync(update));

        var done = await client.PatchAsJsonAsync($"/api/events/{foreign.Id}/done", new { isDone = true });
        Assert.Equal(HttpStatusCode.NotFound, done.StatusCode);
        Assert.Equal("Hidden", foreign.Title);
        Assert.False(foreign.IsDone);
    }

    [Fact]
    public async Task Update_SyncedEvent_ReturnsItUpdatedInGoogle()
    {
        var calendarEvent = SavedSyncedEvent();
        var link = _links.Add(_user.Id, EventLinkType.Client, "Luna Café");
        _connections.Connect(_user.Id);

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/events/{calendarEvent.Id}", new
        {
            title = "Reunión",
            description = "Con Ana",
            startsAt = "2026-12-23T10:00:00-03:00",
            endsAt = "2026-12-23T11:30:00-03:00",
            isDone = true,
            link = new { type = "Client", id = link.Id }
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Reunión", json.GetProperty("title").GetString());
        Assert.Equal("2026-12-23T13:00:00Z", json.GetProperty("startsAt").GetString());
        Assert.True(json.GetProperty("isDone").GetBoolean());
        Assert.Equal("Luna Café", json.GetProperty("link").GetProperty("name").GetString());
        Assert.Equal("Synced", json.GetProperty("syncStatus").GetString());
        Assert.Equal("Reunión · Luna Café", Assert.Single(_google.Updated).Data.Summary);
    }

    [Fact]
    public async Task Update_WhenGoogleFails_ReturnsOkWithPendingEvent()
    {
        var calendarEvent = SavedSyncedEvent();
        _connections.Connect(_user.Id);
        _google.NextUpdateStatus = GoogleEventUpdateStatus.Unavailable;

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/events/{calendarEvent.Id}", new
        {
            title = "Reunión",
            startsAt = "2026-12-23T00:00:00Z",
            isAllDay = true
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Pending", json.GetProperty("syncStatus").GetString());
        Assert.Equal("GoogleUnavailable", json.GetProperty("syncError").GetString());
        Assert.Equal("2026-12-24T00:00:00Z", json.GetProperty("endsAt").GetString());
        Assert.Equal("Reunión", calendarEvent.Title);
    }

    [Fact]
    public async Task Update_WithInvalidDates_ReturnsBadRequest()
    {
        var calendarEvent = SavedSyncedEvent();

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/events/{calendarEvent.Id}", new
        {
            title = "Reunión",
            startsAt = "2026-12-23T10:00:00Z",
            endsAt = "2026-12-23T09:00:00Z"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("invalid_dates", await ErrorCodeAsync(response));
        Assert.Equal("Entrega", calendarEvent.Title);
    }

    [Fact]
    public async Task Update_WithLinkOfAnotherUser_ReturnsNotFound()
    {
        var calendarEvent = SavedSyncedEvent();
        var foreignLink = _links.Add(_otherUser.Id, EventLinkType.Project, "Foreign");

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/events/{calendarEvent.Id}", new
        {
            title = "Reunión",
            startsAt = "2026-12-23T10:00:00Z",
            endsAt = "2026-12-23T11:00:00Z",
            link = new { type = "Project", id = foreignLink.Id }
        });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("link_not_found", await ErrorCodeAsync(response));
    }

    [Fact]
    public async Task SetDone_MarksTheEventWithoutCallingGoogle()
    {
        var calendarEvent = SavedSyncedEvent();
        _connections.Connect(_user.Id);

        var response = await CreateClient(_user).PatchAsJsonAsync($"/api/events/{calendarEvent.Id}/done", new { isDone = true });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(json.GetProperty("isDone").GetBoolean());
        Assert.Equal("Synced", json.GetProperty("syncStatus").GetString());
        Assert.Empty(_google.Updated);
    }

    [Fact]
    public async Task SetDone_WithoutIsDone_ReturnsBadRequest()
    {
        var calendarEvent = SavedSyncedEvent();

        var response = await CreateClient(_user).PatchAsJsonAsync($"/api/events/{calendarEvent.Id}/done", new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.False(calendarEvent.IsDone);
    }

    private CalendarEvent SavedSyncedEvent()
    {
        var start = new DateTime(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);
        var calendarEvent = new CalendarEvent(_user.Id, "Entrega", null, start, start.AddHours(1), false, null);
        calendarEvent.MarkSynced("google-id");
        _events.Saved.Add(calendarEvent);
        return calendarEvent;
    }

    [Fact]
    public async Task List_FromDate_ReturnsUpcomingEventsWithLinkProject()
    {
        var projectId = Guid.NewGuid();
        var link = _links.Add(_user.Id, EventLinkType.Task, "Wireframes", projectId);
        var start = new DateTime(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);
        _events.Saved.Add(new CalendarEvent(_user.Id, "Past", null, start.AddDays(-30), start.AddDays(-30).AddHours(1), false, null));
        _events.Saved.Add(new CalendarEvent(_user.Id, "Entrega", null, start, start.AddHours(1), false, link));

        var json = await CreateClient(_user).GetFromJsonAsync<JsonElement>("/api/events?from=2026-12-10T03:00:00Z");

        var calendarEvent = Assert.Single(json.EnumerateArray());
        Assert.Equal("Entrega", calendarEvent.GetProperty("title").GetString());
        Assert.Equal("Task", calendarEvent.GetProperty("link").GetProperty("type").GetString());
        Assert.Equal(projectId, calendarEvent.GetProperty("link").GetProperty("projectId").GetGuid());
    }

    [Fact]
    public async Task List_ByAnotherUsersEntity_ReturnsNotFound()
    {
        var foreign = _links.Add(_otherUser.Id, EventLinkType.Client, "Foreign");

        var response = await CreateClient(_user).GetAsync($"/api/events?linkType=Client&linkId={foreign.Id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("link_not_found", await ErrorCodeAsync(response));
    }

    [Theory]
    [InlineData("linkType=Project")]
    [InlineData("linkId=6f1c1f8e-0000-4000-8000-000000000000")]
    [InlineData("from=2026-12-10T00:00:00Z&to=2026-12-01T00:00:00Z")]
    [InlineData("limit=0")]
    public async Task List_WithInvalidFilters_ReturnsBadRequest(string query)
    {
        var response = await CreateClient(_user).GetAsync($"/api/events?{query}");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("invalid_query", await ErrorCodeAsync(response));
    }

    private static async Task<string?> ErrorCodeAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString();

    private HttpClient CreateClient(User authenticatedUser)
    {
        var client = factory
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<ICalendarEventRepository>(_events);
                services.AddSingleton<IEventLinkResolver>(_links);
                services.AddSingleton<IGoogleCalendarConnectionRepository>(_connections);
                services.AddSingleton<IGoogleCalendarEventGateway>(_google);
                services.AddSingleton<ITokenProtector>(new PrefixTokenProtector());
            }))
            .CreateClient();
        client.DefaultRequestHeaders.Authorization = Bearer(authenticatedUser);
        return client;
    }

    private AuthenticationHeaderValue Bearer(User user)
    {
        var jwtOptions = factory.Services.GetRequiredService<IOptions<JwtOptions>>();
        return new AuthenticationHeaderValue("Bearer", new JwtTokenGenerator(jwtOptions).Generate(user));
    }
}
