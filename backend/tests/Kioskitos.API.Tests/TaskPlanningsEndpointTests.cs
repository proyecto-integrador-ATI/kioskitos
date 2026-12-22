using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Kioskitos.Application.Projects;
using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Auth;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Kioskitos.API.Tests;

/// <summary>HTTP contract of the planned blocks of a task, with in-memory repositories.</summary>
public sealed class TaskPlanningsEndpointTests : IClassFixture<KioskitosWebApplicationFactory>
{
    private readonly KioskitosWebApplicationFactory _factory;
    private readonly User _user = new("google-sub", "user@example.com", "Test User");
    private readonly User _otherUser = new("other-sub", "other@example.com", "Other User");

    private readonly InMemoryProjectRepository _projects = new();
    private readonly InMemoryProjectTaskRepository _tasks;

    public TaskPlanningsEndpointTests(KioskitosWebApplicationFactory factory)
    {
        _factory = factory;
        _tasks = new InMemoryProjectTaskRepository(_projects);
    }

    [Fact]
    public async Task Plan_WithoutJwt_ReturnsUnauthorized()
    {
        var response = await _factory.CreateClient().PostAsJsonAsync(
            $"/api/projects/{Guid.NewGuid()}/tasks/{Guid.NewGuid()}/plannings",
            new { startsAt = "2026-12-23T13:00:00Z", endsAt = "2026-12-23T15:00:00Z", isAllDay = false });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Plan_ReturnsCreatedBlockWithLocationOfTheTask()
    {
        var (project, task) = await SeedTaskAsync(_user.Id);

        // Ten to noon in Montevideo.
        var response = await CreateClient(_user).PostAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}/plannings",
            new { startsAt = "2026-12-23T10:00:00-03:00", endsAt = "2026-12-23T12:00:00-03:00", isAllDay = false });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.EndsWith($"/api/projects/{project.Id}/tasks/{task.Id}", response.Headers.Location!.ToString());
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(task.Plannings.Single().Id, json.GetProperty("id").GetGuid());
        Assert.Equal("2026-12-23T13:00:00Z", json.GetProperty("startsAt").GetString());
        Assert.Equal("2026-12-23T15:00:00Z", json.GetProperty("endsAt").GetString());
        Assert.False(json.GetProperty("isAllDay").GetBoolean());
    }

    [Fact]
    public async Task Plan_AllDayWithoutEnd_ReturnsOneDay()
    {
        var (project, task) = await SeedTaskAsync(_user.Id);

        var response = await CreateClient(_user).PostAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}/plannings",
            new { startsAt = "2026-12-23T00:00:00Z", isAllDay = true });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("2026-12-24T00:00:00Z", json.GetProperty("endsAt").GetString());
        Assert.True(json.GetProperty("isAllDay").GetBoolean());
    }

    [Fact]
    public async Task Plan_WithEndBeforeStart_ReturnsInvalidSlotAndSavesNothing()
    {
        var (project, task) = await SeedTaskAsync(_user.Id);

        var response = await CreateClient(_user).PostAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}/plannings",
            new { startsAt = "2026-12-23T15:00:00Z", endsAt = "2026-12-23T13:00:00Z", isAllDay = false });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("invalid_slot", problem.GetProperty("errorCode").GetString());
        Assert.Empty(task.Plannings);
    }

    [Fact]
    public async Task Plan_WithoutStart_ReturnsBadRequest()
    {
        var (project, task) = await SeedTaskAsync(_user.Id);

        var response = await CreateClient(_user).PostAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}/plannings",
            new { endsAt = "2026-12-23T13:00:00Z", isAllDay = false });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("invalid_slot", problem.GetProperty("errorCode").GetString());
        Assert.Empty(task.Plannings);
    }

    [Fact]
    public async Task Plan_TaskOfAnotherUser_ReturnsNotFoundAndSavesNothing()
    {
        var (project, task) = await SeedTaskAsync(_otherUser.Id);

        var response = await CreateClient(_user).PostAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}/plannings",
            new { startsAt = "2026-12-23T13:00:00Z", endsAt = "2026-12-23T15:00:00Z", isAllDay = false });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("task_not_found", problem.GetProperty("errorCode").GetString());
        Assert.Empty(task.Plannings);
    }

    private static readonly DateTime BlockStart = new(2026, 12, 23, 13, 0, 0, DateTimeKind.Utc);

    private static TaskPlanning PlanBlock(ProjectTask task) =>
        task.Plan(new TimeSlot(BlockStart, BlockStart.AddHours(2), false));

    [Fact]
    public async Task RescheduleAndRemove_WithoutJwt_ReturnUnauthorized()
    {
        var route = $"/api/projects/{Guid.NewGuid()}/tasks/{Guid.NewGuid()}/plannings/{Guid.NewGuid()}";
        var client = _factory.CreateClient();

        var put = await client.PutAsJsonAsync(route, new { startsAt = "2026-12-23T13:00:00Z", isAllDay = true });
        var delete = await client.DeleteAsync(route);

        Assert.Equal(HttpStatusCode.Unauthorized, put.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, delete.StatusCode);
    }

    [Fact]
    public async Task Reschedule_ReturnsTheMovedBlock()
    {
        var (project, task) = await SeedTaskAsync(_user.Id);
        var block = PlanBlock(task);

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}/plannings/{block.Id}",
            new { startsAt = "2026-12-28T00:00:00Z", endsAt = "2026-12-30T00:00:00Z", isAllDay = true });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(block.Id, json.GetProperty("id").GetGuid());
        Assert.Equal("2026-12-28T00:00:00Z", json.GetProperty("startsAt").GetString());
        Assert.Equal("2026-12-30T00:00:00Z", json.GetProperty("endsAt").GetString());
        Assert.True(json.GetProperty("isAllDay").GetBoolean());
        Assert.True(block.Slot.IsAllDay);
    }

    [Fact]
    public async Task Reschedule_WithInvalidSlot_ReturnsInvalidSlot()
    {
        var (project, task) = await SeedTaskAsync(_user.Id);
        var block = PlanBlock(task);

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}/plannings/{block.Id}",
            new { startsAt = "2026-12-28T10:00:00Z", isAllDay = false });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("invalid_slot", problem.GetProperty("errorCode").GetString());
        Assert.Equal(BlockStart, block.Slot.StartsAt);
    }

    [Fact]
    public async Task RescheduleAndRemove_UnknownBlock_ReturnPlanningNotFound()
    {
        var (project, task) = await SeedTaskAsync(_user.Id);
        PlanBlock(task);
        var route = $"/api/projects/{project.Id}/tasks/{task.Id}/plannings/{Guid.NewGuid()}";
        var client = CreateClient(_user);

        var put = await client.PutAsJsonAsync(route, new { startsAt = "2026-12-28T00:00:00Z", isAllDay = true });
        var delete = await client.DeleteAsync(route);

        foreach (var response in new[] { put, delete })
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("planning_not_found", problem.GetProperty("errorCode").GetString());
        }
        Assert.Single(task.Plannings);
    }

    [Fact]
    public async Task RescheduleAndRemove_TaskOfAnotherUser_ReturnTaskNotFoundAndKeepTheBlock()
    {
        var (project, task) = await SeedTaskAsync(_otherUser.Id);
        var block = PlanBlock(task);
        var route = $"/api/projects/{project.Id}/tasks/{task.Id}/plannings/{block.Id}";
        var client = CreateClient(_user);

        var put = await client.PutAsJsonAsync(route, new { startsAt = "2026-12-28T00:00:00Z", isAllDay = true });
        var delete = await client.DeleteAsync(route);

        foreach (var response in new[] { put, delete })
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("task_not_found", problem.GetProperty("errorCode").GetString());
        }
        Assert.Equal(BlockStart, Assert.Single(task.Plannings).Slot.StartsAt);
    }

    [Fact]
    public async Task Remove_ReturnsNoContentAndRemovesOnlyThatBlock()
    {
        var (project, task) = await SeedTaskAsync(_user.Id);
        var removed = PlanBlock(task);
        var kept = task.Plan(new TimeSlot(BlockStart.AddDays(1), BlockStart.AddDays(1).AddHours(1), false));

        var response = await CreateClient(_user).DeleteAsync(
            $"/api/projects/{project.Id}/tasks/{task.Id}/plannings/{removed.Id}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Same(kept, Assert.Single(task.Plannings));
    }

    private async Task<(Project Project, ProjectTask Task)> SeedTaskAsync(Guid userId)
    {
        var project = new Project(userId, Guid.NewGuid(), "Website", null, null, null, hasStages: false, dueDate: null);
        _projects.Saved.Add(project);

        var task = new ProjectTask(project.Stages.Single().Id, "Wireframes", null, null, null, false, null);
        await _tasks.AddAsync(task, CancellationToken.None);
        await _tasks.SaveChangesAsync(CancellationToken.None);
        return (project, task);
    }

    private HttpClient CreateClient(User authenticatedUser)
    {
        var client = _factory
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<IProjectRepository>(_projects);
                services.AddSingleton<IProjectTaskRepository>(_tasks);
            }))
            .CreateClient();
        var jwtOptions = _factory.Services.GetRequiredService<IOptions<JwtOptions>>();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", new JwtTokenGenerator(jwtOptions).Generate(authenticatedUser));
        return client;
    }
}
