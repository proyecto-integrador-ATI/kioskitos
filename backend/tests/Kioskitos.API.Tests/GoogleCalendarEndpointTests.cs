using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Auth;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Kioskitos.API.Tests;

public sealed class GoogleCalendarEndpointTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    private readonly User _user = new("google-sub", "user@example.com", "Test User");
    private readonly InMemoryConnectionRepository _connections = new();
    private readonly FakeGoogleCalendarGateway _google = new();

    [Fact]
    public async Task Connect_WithoutJwt_ReturnsUnauthorized()
    {
        var client = factory.CreateClient();

        var response = await client.PostAsJsonAsync(
            "/api/google-calendar/connect", new { code = "any-code" });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Status_WithoutJwt_ReturnsUnauthorized()
    {
        var response = await factory.CreateClient().GetAsync("/api/google-calendar/status");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Status_WhenNotConnected_ReturnsNotConnectedAsText()
    {
        var json = await GetStatusJsonAsync();

        Assert.Equal("NotConnected", json.GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, json.GetProperty("calendarId").ValueKind);
    }

    [Fact]
    public async Task Status_WhenConnected_ReturnsConnectedWithCalendarId()
    {
        _connections.Connect(_user.Id, "calendar-id");

        var json = await GetStatusJsonAsync();

        Assert.Equal("Connected", json.GetProperty("status").GetString());
        Assert.Equal("calendar-id", json.GetProperty("calendarId").GetString());
    }

    [Fact]
    public async Task Status_WhenCalendarWasDeleted_ReturnsNeedsReconnect()
    {
        _connections.Connect(_user.Id);
        _google.CheckStatus = GoogleCalendarCheckStatus.CalendarNotFound;

        var json = await GetStatusJsonAsync();

        Assert.Equal("NeedsReconnect", json.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Status_WhenGoogleIsUnavailable_ReturnsServiceUnavailableProblem()
    {
        _connections.Connect(_user.Id);
        _google.CheckStatus = GoogleCalendarCheckStatus.Unavailable;

        var response = await CreateClient().GetAsync("/api/google-calendar/status");

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("google_unavailable", json.GetProperty("errorCode").GetString());
    }

    [Fact]
    public async Task Connect_WhenGoogleDoesNotAnswerTheCheck_ReturnsServiceUnavailableProblem()
    {
        _connections.Connect(_user.Id);
        var google = new FakeGoogleCalendarGateway(
            new GoogleTokenResult(null, [GoogleCalendarScopes.AppCreated]),
            GoogleCalendarCheckStatus.Unavailable);

        var response = await CreateClient(google).PostAsJsonAsync(
            "/api/google-calendar/connect", new { code = "valid-code" });

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("google_unavailable", json.GetProperty("errorCode").GetString());
    }

    private async Task<JsonElement> GetStatusJsonAsync()
    {
        var response = await CreateClient().GetAsync("/api/google-calendar/status");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private HttpClient CreateClient(IGoogleCalendarGateway? google = null)
    {
        var client = factory
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<IGoogleCalendarConnectionRepository>(_connections);
                services.AddSingleton<IGoogleCalendarGateway>(google ?? _google);
                services.AddSingleton<ITokenProtector>(new PrefixTokenProtector());
            }))
            .CreateClient();
        var jwtOptions = factory.Services.GetRequiredService<IOptions<JwtOptions>>();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", new JwtTokenGenerator(jwtOptions).Generate(_user));
        return client;
    }
}
