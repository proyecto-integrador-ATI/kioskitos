using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Auth;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Kioskitos.API.Tests;

/// <summary>HTTP contract of GET /api/tasks, with an in-memory reader (the SQL is in TasksDatabaseTests).</summary>
public sealed class TasksEndpointTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    private readonly User _user = new("google-sub", "user@example.com", "Test User");
    private readonly InMemoryUserTaskReader _reader = new();

    private static readonly DateTime Monday = new(2026, 12, 14, 3, 0, 0, DateTimeKind.Utc);

    [Theory]
    [InlineData("/api/tasks?unplanned=true")]
    [InlineData("/api/tasks?pending=true")]
    [InlineData("/api/tasks?from=2026-12-14T03:00:00Z&to=2026-12-21T03:00:00Z")]
    public async Task List_WithoutJwt_ReturnsUnauthorized(string route)
    {
        var response = await factory.CreateClient().GetAsync(route);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task List_Window_ReturnsTheBlocksWithEnumsAsText()
    {
        var stageId = Guid.NewGuid();
        var planningId = Guid.NewGuid();
        _reader.Rows.Add((_user.Id, new UserTaskDto(
            Guid.NewGuid(), "Bocetar logotipo", Guid.NewGuid(), "Identidad visual", "Luna Café", stageId, "Propuestas",
            ProjectStatus.InProgress, TaskPriority.High, new DateOnly(2026, 12, 18),
            Monday.AddDays(2).AddHours(7), Monday.AddDays(2).AddHours(9), planningId, false), ProjectStatus.InProgress));

        // Montevideo midnights. A negative offset travels as is; a positive one must send "+" as %2B,
        // because a raw "+" in a query string means a space.
        var response = await CreateClient().GetAsync(
            "/api/tasks?from=2026-12-14T00:00:00-03:00&to=2026-12-21T00:00:00-03:00");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var task = Assert.Single((await response.Content.ReadFromJsonAsync<JsonElement>()).EnumerateArray());
        Assert.Equal("Bocetar logotipo", task.GetProperty("name").GetString());
        Assert.Equal("Identidad visual", task.GetProperty("projectName").GetString());
        Assert.Equal("Luna Café", task.GetProperty("clientName").GetString());
        Assert.Equal(stageId, task.GetProperty("stageId").GetGuid());
        Assert.Equal("Propuestas", task.GetProperty("stageName").GetString());
        Assert.Equal("InProgress", task.GetProperty("status").GetString());
        Assert.Equal("High", task.GetProperty("priority").GetString());
        Assert.Equal("2026-12-18", task.GetProperty("dueDate").GetString());
        Assert.Equal("2026-12-16T10:00:00Z", task.GetProperty("plannedStart").GetString());
        Assert.Equal(planningId, task.GetProperty("planningId").GetGuid());
        Assert.False(task.GetProperty("isAllDay").GetBoolean());
        Assert.Equal(Monday, _reader.LastFilter!.From);
    }

    [Fact]
    public async Task List_Unplanned_ReturnsThemByPriority()
    {
        UserTaskDto Unplanned(string name, TaskPriority priority) => new(
            Guid.NewGuid(), name, Guid.NewGuid(), "Sitio web", "Estudio Sur", null, null,
            ProjectStatus.Planning, priority, null, null, null, null, false);
        _reader.Rows.Add((_user.Id, Unplanned("Ordenar archivos", TaskPriority.Low), ProjectStatus.InProgress));
        _reader.Rows.Add((_user.Id, Unplanned("Banner", TaskPriority.High), ProjectStatus.InProgress));

        // Start of the 22nd in Montevideo, with "-" as is (see the window test for "+").
        var response = await CreateClient().GetAsync("/api/tasks?unplanned=true&since=2026-12-22T00:00:00-03:00");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(["Banner", "Ordenar archivos"], json.EnumerateArray().Select(t => t.GetProperty("name").GetString()));
        Assert.Equal(JsonValueKind.Null, json[0].GetProperty("stageName").ValueKind);
        Assert.Equal(JsonValueKind.Null, json[0].GetProperty("plannedStart").ValueKind);
        Assert.Equal(JsonValueKind.Null, json[0].GetProperty("planningId").ValueKind);
        Assert.Equal(UserTaskListKind.Unplanned, _reader.LastFilter!.Kind);
        Assert.Equal(new DateTime(2026, 12, 22, 3, 0, 0, DateTimeKind.Utc), _reader.LastFilter.Since);
    }

    [Fact]
    public async Task List_Pending_AsksForEveryPendingTask()
    {
        _reader.Rows.Add((_user.Id, new UserTaskDto(
            Guid.NewGuid(), "Banner", Guid.NewGuid(), "Sitio web", "Estudio Sur", null, null,
            ProjectStatus.InProgress, TaskPriority.High, null, null, null, null, false), ProjectStatus.InProgress));

        var response = await CreateClient().GetAsync("/api/tasks?pending=true");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Banner", Assert.Single(json.EnumerateArray()).GetProperty("name").GetString());
        Assert.Equal(UserTaskListKind.Pending, _reader.LastFilter!.Kind);
    }

    [Theory]
    [InlineData("/api/tasks")]
    [InlineData("/api/tasks?from=2026-12-14T03:00:00Z")]
    [InlineData("/api/tasks?from=2026-12-21T03:00:00Z&to=2026-12-14T03:00:00Z")]
    [InlineData("/api/tasks?from=2026-01-01T00:00:00Z&to=2026-12-31T00:00:00Z")]
    [InlineData("/api/tasks?unplanned=true&from=2026-12-14T03:00:00Z&to=2026-12-21T03:00:00Z")]
    [InlineData("/api/tasks?since=2026-12-22T03:00:00Z")]
    [InlineData("/api/tasks?pending=true&unplanned=true")]
    [InlineData("/api/tasks?pending=true&since=2026-12-22T03:00:00Z")]
    public async Task List_WithInvalidFilters_ReturnsInvalidQuery(string route)
    {
        var response = await CreateClient().GetAsync(route);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("invalid_query", problem.GetProperty("errorCode").GetString());
        Assert.Null(_reader.LastFilter);
    }

    [Theory]
    [InlineData("/api/tasks?from=yesterday&to=2026-12-21T03:00:00Z")]
    [InlineData("/api/tasks?unplanned=maybe")]
    [InlineData("/api/tasks?unplanned=true&since=today")]
    public async Task List_WithUnreadableValues_ReturnsBadRequest(string route)
    {
        var response = await CreateClient().GetAsync(route);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null(_reader.LastFilter);
    }

    private HttpClient CreateClient()
    {
        var client = factory
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
                services.AddSingleton<IUserTaskReader>(_reader)))
            .CreateClient();
        var jwtOptions = factory.Services.GetRequiredService<IOptions<JwtOptions>>();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", new JwtTokenGenerator(jwtOptions).Generate(_user));
        return client;
    }
}
