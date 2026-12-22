using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Auth;
using Kioskitos.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Kioskitos.API.Tests;

/// <summary>
/// The planning endpoints end to end against the real database: HTTP, services, EF and Postgres,
/// with no fakes. The detailed cases are in TaskPlanningsEndpointTests.
/// </summary>
public sealed class TaskPlanningsDatabaseTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    [RequiresDatabaseFact]
    public async Task PlanMoveAndRemove_ThroughTheApi_ChangeTheCalendarTheListsAndTheDetail()
    {
        var seed = await SeedAsync();
        try
        {
            var client = ClientFor(seed.User);
            var task = $"/api/projects/{seed.Project.Id}/tasks/{seed.Task.Id}";

            // A block yesterday and one tomorrow, relative to the 23rd in Montevideo.
            var past = await client.PostAsJsonAsync($"{task}/plannings",
                new { startsAt = "2026-12-22T10:00:00-03:00", endsAt = "2026-12-22T12:00:00-03:00", isAllDay = false });
            var future = await client.PostAsJsonAsync($"{task}/plannings",
                new { startsAt = "2026-12-24T00:00:00Z", isAllDay = true });
            Assert.Equal(HttpStatusCode.Created, past.StatusCode);
            Assert.Equal(HttpStatusCode.Created, future.StatusCode);
            var futureId = (await future.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

            var detail = await client.GetFromJsonAsync<JsonElement>(task);
            Assert.Equal(
                ["2026-12-22T13:00:00Z", "2026-12-24T00:00:00Z"],
                detail.GetProperty("plannings").EnumerateArray().Select(p => p.GetProperty("startsAt").GetString()));
            Assert.Equal("InProgress", detail.GetProperty("status").GetString()); // planning keeps the status

            var week = await client.GetFromJsonAsync<JsonElement>(
                "/api/tasks?from=2026-12-21T03:00:00Z&to=2026-12-28T03:00:00Z");
            Assert.Equal(2, week.EnumerateArray().Count(t => t.GetProperty("id").GetGuid() == seed.Task.Id));

            const string toPlan = "/api/tasks?unplanned=true&since=2026-12-23T00:00:00-03:00";
            Assert.DoesNotContain(seed.Task.Id, await IdsAsync(client, toPlan)); // tomorrow's block is ahead

            var moved = await client.PutAsJsonAsync($"{task}/plannings/{futureId}",
                new { startsAt = "2026-12-21T00:00:00Z", isAllDay = true });
            Assert.Equal(HttpStatusCode.OK, moved.StatusCode);
            Assert.Contains(seed.Task.Id, await IdsAsync(client, toPlan)); // only past blocks left

            var removed = await client.DeleteAsync($"{task}/plannings/{futureId}");
            Assert.Equal(HttpStatusCode.NoContent, removed.StatusCode);

            using var scope = factory.Services.CreateScope();
            var saved = await scope.ServiceProvider.GetRequiredService<AppDbContext>()
                .TaskPlannings.AsNoTracking().Where(p => p.TaskId == seed.Task.Id).ToListAsync();
            var left = Assert.Single(saved);
            Assert.Equal(new TimeSlot(
                new DateTime(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc),
                new DateTime(2026, 12, 22, 15, 0, 0, DateTimeKind.Utc),
                false), left.Slot);
        }
        finally
        {
            await CleanUpAsync(seed.User);
        }
    }

    [RequiresDatabaseFact]
    public async Task Plan_TaskOfAnotherUser_ReturnsNotFoundAndSavesNothing()
    {
        var seed = await SeedAsync();
        var intruder = new User($"sub-{Guid.NewGuid()}", "plannings-intruder@example.com", "Intruder");
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(intruder);
            await db.SaveChangesAsync();
        }

        try
        {
            // Even knowing both ids, the intruder cannot plan the task.
            var response = await ClientFor(intruder).PostAsJsonAsync(
                $"/api/projects/{seed.Project.Id}/tasks/{seed.Task.Id}/plannings",
                new { startsAt = "2026-12-24T00:00:00Z", isAllDay = true });

            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            using var scope = factory.Services.CreateScope();
            Assert.False(await scope.ServiceProvider.GetRequiredService<AppDbContext>()
                .TaskPlannings.AnyAsync(p => p.TaskId == seed.Task.Id));
        }
        finally
        {
            await CleanUpAsync(seed.User);
            await CleanUpAsync(intruder);
        }
    }

    [RequiresDatabaseFact]
    public async Task Remove_TheSameBlockTwiceAtOnce_ReturnsNotFoundForTheSecond()
    {
        var seed = await SeedAsync();
        try
        {
            var client = ClientFor(seed.User);
            var plannings = $"/api/projects/{seed.Project.Id}/tasks/{seed.Task.Id}/plannings";

            // Several rounds, because the requests do not always overlap.
            for (var round = 0; round < 5; round++)
            {
                var created = await client.PostAsJsonAsync(plannings, new { startsAt = "2026-12-24T00:00:00Z", isAllDay = true });
                var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

                var responses = await Task.WhenAll(
                    client.DeleteAsync($"{plannings}/{id}"), client.DeleteAsync($"{plannings}/{id}"));

                Assert.Equal(
                    [HttpStatusCode.NoContent, HttpStatusCode.NotFound],
                    responses.Select(r => r.StatusCode).Order());
            }
        }
        finally
        {
            await CleanUpAsync(seed.User);
        }
    }

    private sealed record Seed(User User, Project Project, ProjectTask Task);

    private async Task<Seed> SeedAsync()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "plannings-db@example.com", "Db User");
        var client = new Client(user.Id, "Luna Café", null, null);
        client.AddContact("Ana", "ana@luna.com", "099123456");
        var project = new Project(user.Id, client.Id, "Website", null, null, null, false, null);
        var task = new ProjectTask(
            project.Stages.Single().Id, "Wireframes", null, null, null, false, null, ProjectStatus.InProgress);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Users.Add(user);
        db.Clients.Add(client);
        db.Projects.Add(project);
        db.Tasks.Add(task);
        await db.SaveChangesAsync();

        return new Seed(user, project, task);
    }

    private HttpClient ClientFor(User user)
    {
        var client = factory.CreateClient();
        var jwtOptions = factory.Services.GetRequiredService<IOptions<JwtOptions>>();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", new JwtTokenGenerator(jwtOptions).Generate(user));
        return client;
    }

    private static async Task<IReadOnlyList<Guid>> IdsAsync(HttpClient client, string route) =>
        (await client.GetFromJsonAsync<JsonElement>(route))
        .EnumerateArray().Select(t => t.GetProperty("id").GetGuid()).ToList();

    // Deleting the user cascades to clients, projects, stages, tasks and their planned blocks.
    private async Task CleanUpAsync(User user)
    {
        using var scope = factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>()
            .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
    }
}
