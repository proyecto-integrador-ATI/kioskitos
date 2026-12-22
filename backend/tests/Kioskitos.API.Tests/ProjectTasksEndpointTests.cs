using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Kioskitos.Application.Projects;
using Kioskitos.Application.ProjectTasks;
using Kioskitos.Application.Tags;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Kioskitos.API.Tests;

public sealed class ProjectTasksEndpointTests : IClassFixture<KioskitosWebApplicationFactory>
{
    private readonly KioskitosWebApplicationFactory _factory;
    private readonly User _user = new("google-sub", "user@example.com", "Test User");
    private readonly User _otherUser = new("other-sub", "other@example.com", "Other User");

    private readonly InMemoryProjectRepository _projects = new();
    private readonly InMemoryProjectTaskRepository _tasks;

    public ProjectTasksEndpointTests(KioskitosWebApplicationFactory factory)
    {
        _factory = factory;
        _tasks = new InMemoryProjectTaskRepository(_projects);
    }

    public static TheoryData<string> ProtectedRoutes => new()
    {
        $"/api/projects/{Guid.NewGuid()}/tasks",
        $"/api/projects/{Guid.NewGuid()}/tasks/{Guid.NewGuid()}",
        $"/api/projects/{Guid.NewGuid()}/stages/{Guid.NewGuid()}/tasks"
    };

    [Theory]
    [MemberData(nameof(ProtectedRoutes))]
    public async Task Get_WithoutJwt_ReturnsUnauthorized(string route)
    {
        var response = await _factory.CreateClient().GetAsync(route);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task List_FiltersByStatusSentAsText()
    {
        var project = SeedProject(_user.Id);
        var stage = project.Stages.Single();
        await SeedTaskAsync(stage, "Wireframes", ProjectStatus.InProgress);
        await SeedTaskAsync(stage, "Landing", ProjectStatus.Planning);

        var response = await CreateClient(_user).GetAsync($"/api/projects/{project.Id}/tasks?status=InProgress");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        var task = Assert.Single(json.EnumerateArray());
        Assert.Equal("Wireframes", task.GetProperty("name").GetString());
        Assert.Equal("InProgress", task.GetProperty("status").GetString());
        Assert.Equal("Medium", task.GetProperty("priority").GetString());
        Assert.Equal(JsonValueKind.Null, task.GetProperty("stageId").ValueKind);
        Assert.False(task.TryGetProperty("description", out _)); // the list DTO has no long texts
    }

    [Fact]
    public async Task List_WithUnknownStatus_ReturnsBadRequest()
    {
        var project = SeedProject(_user.Id);

        var response = await CreateClient(_user).GetAsync($"/api/projects/{project.Id}/tasks?status=Unknown");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Endpoints_OfAnotherUsersProject_ReturnNotFound()
    {
        var project = SeedProject(_otherUser.Id, "Design");
        var stage = project.Stages.Single();
        var task = await SeedTaskAsync(stage, "Wireframes", ProjectStatus.Planning);
        var client = CreateClient(_user);

        Assert.Equal(HttpStatusCode.NotFound,
            (await client.GetAsync($"/api/projects/{project.Id}/tasks")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await client.GetAsync($"/api/projects/{project.Id}/stages/{stage.Id}/tasks")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await client.GetAsync($"/api/projects/{project.Id}/tasks/{task.Id}")).StatusCode);
    }

    [Fact]
    public async Task GetById_ReturnsDetail()
    {
        var project = SeedProject(_user.Id, "Design");
        var stage = project.Stages.Single();
        var task = await SeedTaskAsync(stage, "Wireframes", ProjectStatus.Planning);

        var json = await CreateClient(_user)
            .GetFromJsonAsync<JsonElement>($"/api/projects/{project.Id}/tasks/{task.Id}");

        Assert.Equal(stage.Id, json.GetProperty("stageId").GetGuid());
        Assert.Equal("Home and contact", json.GetProperty("description").GetString());
        Assert.Equal("Ask for the logo", json.GetProperty("comments").GetString());
        Assert.Empty(json.GetProperty("plannings").EnumerateArray());
    }

    [Fact]
    public async Task GetById_ReturnsThePlannedBlocks()
    {
        var project = SeedProject(_user.Id);
        var task = await SeedTaskAsync(project.Stages.Single(), "Wireframes", ProjectStatus.Planning);
        var start = new DateTime(2026, 12, 23, 13, 0, 0, DateTimeKind.Utc);
        var planning = task.Plan(new TimeSlot(start, start.AddHours(2), false));

        var json = await CreateClient(_user)
            .GetFromJsonAsync<JsonElement>($"/api/projects/{project.Id}/tasks/{task.Id}");

        var block = Assert.Single(json.GetProperty("plannings").EnumerateArray());
        Assert.Equal(planning.Id, block.GetProperty("id").GetGuid());
        Assert.Equal("2026-12-23T13:00:00Z", block.GetProperty("startsAt").GetString());
        Assert.Equal("2026-12-23T15:00:00Z", block.GetProperty("endsAt").GetString());
        Assert.False(block.GetProperty("isAllDay").GetBoolean());
    }

    [Fact]
    public async Task Create_ReturnsLocationOfTheNewTask()
    {
        var project = SeedProject(_user.Id);

        var response = await CreateClient(_user)
            .PostAsJsonAsync($"/api/projects/{project.Id}/tasks", new { name = "Wireframes" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var saved = Assert.Single(_tasks.Saved);
        Assert.EndsWith($"/api/projects/{project.Id}/tasks/{saved.Id}", response.Headers.Location!.ToString());
    }

    [Fact]
    public async Task Update_WithoutJwt_ReturnsUnauthorized()
    {
        var response = await _factory.CreateClient().PutAsJsonAsync(
            $"/api/projects/{Guid.NewGuid()}/tasks/{Guid.NewGuid()}", new { name = "Landing", status = "Planning", priority = "Medium" });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Update_ReturnsTheUpdatedTask()
    {
        var project = SeedProject(_user.Id, "Design", "Development");
        var development = project.Stages.Single(s => s.StageName!.Name == "Development");
        var task = await SeedTaskAsync(project.Stages.Single(s => s.StageName!.Name == "Design"),
            "Wireframes", ProjectStatus.Planning);

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}",
            new { stageId = development.Id, name = "Landing", status = "InReview", priority = "High", tags = new[] { "Web" } });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Landing", json.GetProperty("name").GetString());
        Assert.Equal("InReview", json.GetProperty("status").GetString());
        Assert.Equal("High", json.GetProperty("priority").GetString());
        Assert.Equal(development.Id, json.GetProperty("stageId").GetGuid());
        Assert.Equal("Web", json.GetProperty("tags")[0].GetProperty("name").GetString());
    }

    [Fact]
    public async Task Update_WithoutStatus_ReturnsBadRequest()
    {
        var project = SeedProject(_user.Id);
        var task = await SeedTaskAsync(project.Stages.Single(), "Wireframes", ProjectStatus.Planning);

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}", new { name = "Landing" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("Wireframes", task.Name);
    }

    [Fact]
    public async Task Update_WithoutPriority_ReturnsBadRequestAndKeepsTask()
    {
        var project = SeedProject(_user.Id);
        var task = await SeedTaskAsync(project.Stages.Single(), "Wireframes", ProjectStatus.Planning);

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}", new { name = "Landing", status = "Planning" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("Wireframes", task.Name);
    }

    [Theory]
    [InlineData("\"Urgent\"")]
    [InlineData("42")]
    public async Task CreateAndUpdate_WithInvalidPriority_ReturnBadRequest(string priority)
    {
        var project = SeedProject(_user.Id);
        var task = await SeedTaskAsync(project.Stages.Single(), "Wireframes", ProjectStatus.Planning);
        var client = CreateClient(_user);
        var saved = _tasks.Saved.Count;

        var created = await client.PostAsync($"/api/projects/{project.Id}/tasks", JsonBody(
            $$"""{"name": "Landing", "priority": {{priority}}}"""));
        var updated = await client.PutAsync($"/api/projects/{project.Id}/tasks/{task.Id}", JsonBody(
            $$"""{"name": "Landing", "status": "Planning", "priority": {{priority}}}"""));

        Assert.Equal(HttpStatusCode.BadRequest, created.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, updated.StatusCode);
        Assert.Equal(saved, _tasks.Saved.Count);
        Assert.Equal(TaskPriority.Medium, task.Priority);
    }

    [Fact]
    public async Task Update_ToStageOfAnotherProject_ReturnsInvalidStage()
    {
        var project = SeedProject(_user.Id, "Design");
        var otherProject = SeedProject(_user.Id, "Design");
        var task = await SeedTaskAsync(project.Stages.Single(), "Wireframes", ProjectStatus.Planning);

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}",
            new { stageId = otherProject.Stages.Single().Id, name = "Landing", status = "Planning", priority = "Medium" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("invalid_stage", problem.GetProperty("errorCode").GetString());
    }

    [Fact]
    public async Task ChangeStatus_ReturnsTheTaskWithTheNewStatus()
    {
        var project = SeedProject(_user.Id);
        var task = await SeedTaskAsync(project.Stages.Single(), "Wireframes", ProjectStatus.Planning);

        var response = await CreateClient(_user).PatchAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}/status", new { status = "Finished" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Finished", json.GetProperty("status").GetString());
        Assert.Equal("Wireframes", json.GetProperty("name").GetString());
    }

    [Fact]
    public async Task UpdateAndChangeStatus_OfAnotherUsersTask_ReturnNotFound()
    {
        var project = SeedProject(_otherUser.Id);
        var task = await SeedTaskAsync(project.Stages.Single(), "Wireframes", ProjectStatus.Planning);
        var client = CreateClient(_user);

        var put = await client.PutAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}", new { name = "Landing", status = "Planning", priority = "Medium" });
        var patch = await client.PatchAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}/status", new { status = "Finished" });

        Assert.Equal(HttpStatusCode.NotFound, put.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, patch.StatusCode);
        Assert.Equal(ProjectStatus.Planning, task.Status);
        Assert.Equal("Wireframes", task.Name);
    }

    [Fact]
    public async Task CreateAndUpdate_WithCommaDecimalCulture_ValidateEstimatedHours()
    {
        var project = SeedProject(_user.Id);
        var client = CreateClient(_user, requestCulture: "es-UY");

        var created = await client.PostAsJsonAsync(
            $"/api/projects/{project.Id}/tasks", new { name = "Wireframes", estimatedHours = 12.5m });

        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var saved = Assert.Single(_tasks.Saved);
        Assert.Equal(12.5m, saved.EstimatedHours);

        var updated = await client.PutAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{saved.Id}",
            new { name = "Wireframes", status = "Planning", priority = "Medium", estimatedHours = 10000m });

        Assert.Equal(HttpStatusCode.BadRequest, updated.StatusCode);
        Assert.Equal(12.5m, saved.EstimatedHours);
    }

    [Fact]
    public async Task Delete_WithoutJwt_ReturnsUnauthorized()
    {
        var response = await _factory.CreateClient().DeleteAsync(
            $"/api/projects/{Guid.NewGuid()}/tasks/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Delete_ReturnsNoContentAndRemovesTheTask()
    {
        var project = SeedProject(_user.Id);
        var task = await SeedTaskAsync(project.Stages.Single(), "Wireframes", ProjectStatus.Planning);
        var client = CreateClient(_user);

        var response = await client.DeleteAsync($"/api/projects/{project.Id}/tasks/{task.Id}");
        var get = await client.GetAsync($"/api/projects/{project.Id}/tasks/{task.Id}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, get.StatusCode);
        Assert.DoesNotContain(task, _tasks.Saved);
    }

    [Fact]
    public async Task Delete_OfAnotherUsersTask_ReturnsNotFoundAndKeepsIt()
    {
        var project = SeedProject(_otherUser.Id);
        var task = await SeedTaskAsync(project.Stages.Single(), "Wireframes", ProjectStatus.Planning);

        var response = await CreateClient(_user).DeleteAsync($"/api/projects/{project.Id}/tasks/{task.Id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("task_not_found", problem.GetProperty("errorCode").GetString());
        Assert.Contains(task, _tasks.Saved);
    }

    private Project SeedProject(Guid userId, params string[] stageNames)
    {
        var project = new Project(userId, Guid.NewGuid(), "Website", null, null, null,
            hasStages: stageNames.Length > 0, dueDate: null);

        foreach (var name in stageNames)
        {
            project.AddStage(new StageName(userId, name));
        }

        _projects.Saved.Add(project);
        return project;
    }

    // Raw JSON, to send values an anonymous object cannot (an unknown enum name or a number).
    private static StringContent JsonBody(string json) => new(json, System.Text.Encoding.UTF8, "application/json");

    private async Task<ProjectTask> SeedTaskAsync(Stage stage, string name, ProjectStatus status)
    {
        var task = new ProjectTask(stage.Id, name, "Home and contact", 4, null, true, "Ask for the logo", status);
        await _tasks.AddAsync(task, CancellationToken.None);
        await _tasks.SaveChangesAsync(CancellationToken.None);
        return task;
    }

    // requestCulture runs every request under that culture. Setting it in the test is not enough:
    // the test server does not flow the test's execution context (and its culture) into requests.
    private HttpClient CreateClient(User authenticatedUser, string? requestCulture = null)
    {
        var client = _factory
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<IProjectRepository>(_projects);
                services.AddSingleton<IProjectTaskRepository>(_tasks);
                services.AddSingleton<ITagRepository>(new InMemoryTagRepository());
                if (requestCulture is not null)
                {
                    services.AddSingleton<IStartupFilter>(new RequestCultureStartupFilter(requestCulture));
                }
            }))
            .CreateClient();
        client.DefaultRequestHeaders.Authorization = Bearer(authenticatedUser);
        return client;
    }

    private AuthenticationHeaderValue Bearer(User user)
    {
        var jwtOptions = _factory.Services.GetRequiredService<IOptions<JwtOptions>>();
        return new AuthenticationHeaderValue("Bearer", new JwtTokenGenerator(jwtOptions).Generate(user));
    }

    private sealed class RequestCultureStartupFilter(string culture) : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use(async (context, nextMiddleware) =>
            {
                CultureInfo.CurrentCulture = new CultureInfo(culture);
                await nextMiddleware(context);
            });
            next(app);
        };
    }
}
