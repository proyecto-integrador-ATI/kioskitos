using Kioskitos.Application.ProjectProgress;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Kioskitos.API.Tests;

/// <summary>Checks the SQL of <see cref="ProjectProgressReader"/> against the real database.</summary>
public sealed class ProjectSummaryDatabaseTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    private static readonly DateOnly Day = new(2026, 12, 10);

    [RequiresDatabaseFact]
    public async Task Read_ReturnsStagesCountsAndTheClosestPendingTasks()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "summary@example.com", "Db User");
        var client = new Client(user.Id, "Luna Café", null, null);
        client.AddContact("Ana", "ana@luna.com", "099123456");
        var staged = new Project(user.Id, client.Id, "Website", null, null, null, true, null);
        staged.AddStage(new StageName(user.Id, "Design"));
        var simple = new Project(user.Id, client.Id, "Logo", null, null, null, false, null);
        var design = staged.Stages.Single();
        var generic = simple.Stages.Single();

        ProjectTask Task(Stage stage, string name, DateOnly? due, ProjectStatus status = ProjectStatus.Planning) =>
            new(stage.Id, name, null, null, due, false, null, status);

        ProjectTask[] tasks =
        [
            Task(design, "Later", Day.AddDays(5)),
            Task(design, "Overdue", Day.AddDays(-5), ProjectStatus.InProgress),
            Task(design, "Beyond the limit", Day.AddDays(9)),
            Task(design, "Undated", null),
            Task(design, "Finished", Day, ProjectStatus.Finished),
            Task(design, "Discarded", Day, ProjectStatus.Discarded),
            Task(generic, "Sketch", Day)
        ];

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Add(user);
        db.Add(client);
        db.AddRange(staged, simple);
        db.AddRange(tasks);
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();

        try
        {
            var reader = new ProjectProgressReader(db);

            var data = await reader.ReadAsync(user.Id, staged.Id, 2, CancellationToken.None);
            Assert.Equal(new StageRow(design.Id, "Design", 0, ProjectStatus.Planning), Assert.Single(data!.Stages));
            Assert.Equal(6, data.TaskCounts.Sum(c => c.Count));
            Assert.Equal(3, data.TaskCounts.Single(c => c.Status == ProjectStatus.Planning).Count);
            Assert.Equal(["Overdue", "Later"], data.UpcomingTasks.Select(t => t.Name));
            Assert.All(data.UpcomingTasks, t => Assert.Equal("Design", t.StageName));

            // The generic stage is hidden, but its tasks count.
            var withoutStages = await reader.ReadAsync(user.Id, simple.Id, 2, CancellationToken.None);
            Assert.Empty(withoutStages!.Stages);
            Assert.Equal(1, withoutStages.TaskCounts.Single().Count);
            Assert.Null(withoutStages.UpcomingTasks.Single().StageName);

            Assert.Null(await reader.ReadAsync(Guid.NewGuid(), staged.Id, 2, CancellationToken.None));
        }
        finally
        {
            await db.Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }
}
