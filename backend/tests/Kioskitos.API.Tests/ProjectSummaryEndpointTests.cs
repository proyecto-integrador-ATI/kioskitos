using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Kioskitos.Application.ProjectProgress;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Auth;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Kioskitos.API.Tests;

/// <summary>HTTP contract of the summary, with an in-memory reader (the SQL is in ProjectSummaryDatabaseTests).</summary>
public sealed class ProjectSummaryEndpointTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    private readonly User _user = new("google-sub", "user@example.com", "Test User");
    private readonly InMemoryProjectProgressReader _reader = new();

    [Fact]
    public async Task Get_WithoutJwt_ReturnsUnauthorized()
    {
        var response = await factory.CreateClient().GetAsync($"/api/projects/{Guid.NewGuid()}/summary");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Get_ReturnsTheProgressWithEnumsAsText()
    {
        var projectId = Guid.NewGuid();
        var stage = new StageRow(Guid.NewGuid(), "Propuestas", 0, ProjectStatus.InProgress);
        _reader.Projects[(_user.Id, projectId)] = new ProjectProgressData(
            [stage],
            [new TaskCountRow(stage.Id, ProjectStatus.Planning, 1)],
            [new UpcomingTaskDto(Guid.NewGuid(), "Bocetar logotipo", "Propuestas", new DateOnly(2026, 12, 4))]);

        var response = await CreateClient().GetAsync($"/api/projects/{projectId}/summary");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(1, json.GetProperty("tasks").GetProperty("total").GetInt32());
        Assert.Equal("Planning", json.GetProperty("tasks").GetProperty("byStatus")[0].GetProperty("status").GetString());
        Assert.Equal("InProgress", json.GetProperty("stages")[0].GetProperty("status").GetString());
        Assert.Equal("2026-12-04", json.GetProperty("upcomingTasks")[0].GetProperty("dueDate").GetString());
    }

    [Fact]
    public async Task Get_ProjectOfAnotherUser_ReturnsNotFound()
    {
        var projectId = Guid.NewGuid();
        _reader.Projects[(Guid.NewGuid(), projectId)] = new ProjectProgressData([], [], []);

        var response = await CreateClient().GetAsync($"/api/projects/{projectId}/summary");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    private HttpClient CreateClient()
    {
        var client = factory
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
                services.AddSingleton<IProjectProgressReader>(_reader)))
            .CreateClient();
        var jwtOptions = factory.Services.GetRequiredService<IOptions<JwtOptions>>();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", new JwtTokenGenerator(jwtOptions).Generate(_user));
        return client;
    }
}
