using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Kioskitos.API.Tests;

/// <summary>Checks the task queries against the real database: ownership through stage and project, filters and tags.</summary>
public sealed class ProjectTasksDatabaseTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    private static readonly DateTime PlannedStart = new(2026, 12, 14, 12, 30, 0, DateTimeKind.Utc);

    [RequiresDatabaseFact]
    public async Task Queries_ReturnOnlyTheUsersTasksWithTags()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "tasks-db@example.com", "Db User");
        var otherUser = new User($"sub-{Guid.NewGuid()}", "tasks-other@example.com", "Other");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var foreignClient = new Client(otherUser.Id, "Foreign", null, null);
        foreignClient.AddContact("Bob", "bob@foreign.com", "099654321");

        var project = new Project(user.Id, client.Id, "App", null, null, null, true, null);
        project.AddStage(new StageName(user.Id, "Design"));
        project.AddStage(new StageName(user.Id, "Development"));
        var design = project.Stages.Single(s => s.StageName!.Name == "Design");
        var development = project.Stages.Single(s => s.StageName!.Name == "Development");
        var foreignProject = new Project(otherUser.Id, foreignClient.Id, "Nope", null, null, null, false, null);

        var wireframes = new ProjectTask(design.Id, "Wireframes", null, null, null, false, null, ProjectStatus.InProgress);
        wireframes.AddTag(new Tag(user.Id, "Web"));
        var landing = new ProjectTask(development.Id, "Landing", null, null, null, false, null);
        var foreignTask = new ProjectTask(foreignProject.Stages.Single().Id, "Hidden", null, null, null, false, null);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.AddRange(user, otherUser);
            db.Clients.AddRange(client, foreignClient);
            db.Projects.AddRange(project, foreignProject);
            db.Tasks.AddRange(wireframes, landing, foreignTask);
            await db.SaveChangesAsync();
        }

        try
        {
            using var scope = factory.Services.CreateScope();
            var repository = new ProjectTaskRepository(scope.ServiceProvider.GetRequiredService<AppDbContext>());
            var ct = CancellationToken.None;

            var all = await repository.ListByProjectAsync(user.Id, project.Id, null, ct);
            Assert.Equal(["Landing", "Wireframes"], all.Select(t => t.Name).Order());
            Assert.Equal("Web", Assert.Single(all.Single(t => t.Id == wireframes.Id).Tags).Tag.Name);

            var inProgress = await repository.ListByProjectAsync(user.Id, project.Id, ProjectStatus.InProgress, ct);
            Assert.Equal(wireframes.Id, Assert.Single(inProgress).Id);

            var ofDesign = await repository.ListByStageAsync(user.Id, design.Id, null, ct);
            Assert.Equal(wireframes.Id, Assert.Single(ofDesign).Id);

            Assert.NotNull(await repository.GetByIdAsync(user.Id, landing.Id, ct));
            Assert.Null(await repository.GetByIdAsync(user.Id, foreignTask.Id, ct));
            Assert.Empty(await repository.ListByProjectAsync(user.Id, foreignProject.Id, null, ct));
            Assert.Empty(await repository.ListByStageAsync(user.Id, foreignProject.Stages.Single().Id, null, ct));
        }
        finally
        {
            // Deleting the users cascades to clients, projects, stages, tasks and tags.
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id || u.Id == otherUser.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task FindForUpdate_SavesNewStageDataAndSyncedTags()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "tasks-update@example.com", "Db User");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var project = new Project(user.Id, client.Id, "App", null, null, null, true, null);
        project.AddStage(new StageName(user.Id, "Design"));
        project.AddStage(new StageName(user.Id, "Development"));
        var design = project.Stages.Single(s => s.StageName!.Name == "Design");
        var development = project.Stages.Single(s => s.StageName!.Name == "Development");

        var web = new Tag(user.Id, "Web");
        var urgent = new Tag(user.Id, "Urgent");
        var task = new ProjectTask(design.Id, "Wireframes", null, null, null, false, null);
        task.AddTag(web);
        task.AddTag(urgent);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Clients.Add(client);
            db.Projects.Add(project);
            db.Tasks.Add(task);
            await db.SaveChangesAsync();
        }

        try
        {
            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var repository = new ProjectTaskRepository(db);
                var tracked = await repository.FindForUpdateAsync(user.Id, task.Id, CancellationToken.None);
                Assert.NotNull(tracked);

                var keptWeb = tracked.Tags.Single(tt => tt.TagId == web.Id).Tag;
                var print = new Tag(user.Id, "Print");
                db.Tags.Add(print);
                tracked.Update(development.Id, "Landing", null, ProjectStatus.InProgress, TaskPriority.High, 3, null, true, null);
                tracked.ReplaceTags([keptWeb, print]);
                tracked.Plan(new TimeSlot(PlannedStart, PlannedStart.AddHours(2), false));
                await repository.SaveChangesAsync(CancellationToken.None);
            }

            using (var scope = factory.Services.CreateScope())
            {
                var repository = new ProjectTaskRepository(scope.ServiceProvider.GetRequiredService<AppDbContext>());
                var saved = await repository.GetByIdAsync(user.Id, task.Id, CancellationToken.None);

                Assert.NotNull(saved);
                Assert.Equal(development.Id, saved.StageId);
                Assert.Equal("Landing", saved.Name);
                Assert.Equal(ProjectStatus.InProgress, saved.Status);
                Assert.Equal(TaskPriority.High, saved.Priority);
                var planning = Assert.Single(saved.Plannings);
                Assert.Equal(task.Id, planning.TaskId);
                Assert.Equal(new TimeSlot(PlannedStart, PlannedStart.AddHours(2), false), planning.Slot);
                Assert.Equal(DateTimeKind.Utc, planning.Slot.StartsAt.Kind);
                Assert.Equal(["Print", "Web"], saved.Tags.Select(tt => tt.Tag.Name).Order());
            }
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task Remove_DeletesTaskTagLinksAndPlanningsButKeepsTagsAndUnlinksEvents()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "tasks-delete@example.com", "Db User");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var project = new Project(user.Id, client.Id, "App", null, null, null, false, null);
        var web = new Tag(user.Id, "Web");
        var task = new ProjectTask(project.Stages.Single().Id, "Wireframes", null, null, null, false, null);
        task.AddTag(web);
        var start = new DateTime(2027, 1, 10, 13, 0, 0, DateTimeKind.Utc);
        var planning = task.Plan(new TimeSlot(start, start.AddHours(2), false));
        var calendarEvent = new CalendarEvent(
            user.Id, "Entrega", null, start, start.AddHours(1), false, new EventLink(EventLinkType.Task, task.Id));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Clients.Add(client);
            db.Projects.Add(project);
            db.Tasks.Add(task);
            db.Events.Add(calendarEvent);
            await db.SaveChangesAsync();
        }

        try
        {
            using (var scope = factory.Services.CreateScope())
            {
                var repository = new ProjectTaskRepository(scope.ServiceProvider.GetRequiredService<AppDbContext>());
                var tracked = await repository.FindForUpdateAsync(user.Id, task.Id, CancellationToken.None);
                Assert.NotNull(tracked);

                repository.Remove(tracked);
                await repository.SaveChangesAsync(CancellationToken.None);
            }

            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

                Assert.False(await db.Tasks.AnyAsync(t => t.Id == task.Id));
                Assert.False(await db.TaskTags.AnyAsync(tt => tt.TaskId == task.Id));
                Assert.False(await db.TaskPlannings.AnyAsync(p => p.Id == planning.Id));
                Assert.True(await db.Tags.AnyAsync(t => t.Id == web.Id));

                var unlinked = await db.Events.SingleAsync(e => e.Id == calendarEvent.Id);
                Assert.Null(unlinked.TaskId);
            }
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task Plannings_AddMoveAndRemove_ArePersistedWithTheTask()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "tasks-plannings@example.com", "Db User");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var project = new Project(user.Id, client.Id, "App", null, null, null, false, null);
        var task = new ProjectTask(project.Stages.Single().Id, "Wireframes", null, null, null, false, null);
        var day = new DateTime(2027, 1, 11, 0, 0, 0, DateTimeKind.Utc);
        var moved = task.Plan(new TimeSlot(PlannedStart, PlannedStart.AddHours(2), false));
        var removed = task.Plan(new TimeSlot(PlannedStart.AddDays(1), PlannedStart.AddDays(1).AddHours(1), false));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Clients.Add(client);
            db.Projects.Add(project);
            db.Tasks.Add(task);
            await db.SaveChangesAsync();
        }

        try
        {
            TaskPlanning added;
            using (var scope = factory.Services.CreateScope())
            {
                var repository = new ProjectTaskRepository(scope.ServiceProvider.GetRequiredService<AppDbContext>());
                var tracked = await repository.FindForUpdateAsync(user.Id, task.Id, CancellationToken.None);
                Assert.NotNull(tracked);
                Assert.Equal(2, tracked.Plannings.Count);

                tracked.Reschedule(moved.Id, new TimeSlot(day, day.AddDays(2), true));
                tracked.RemovePlanning(removed.Id);
                added = tracked.Plan(new TimeSlot(PlannedStart.AddDays(7), PlannedStart.AddDays(7).AddHours(3), false));
                await repository.SaveChangesAsync(CancellationToken.None);
            }

            using (var scope = factory.Services.CreateScope())
            {
                var repository = new ProjectTaskRepository(scope.ServiceProvider.GetRequiredService<AppDbContext>());
                var saved = await repository.GetByIdAsync(user.Id, task.Id, CancellationToken.None);

                Assert.NotNull(saved);
                Assert.Equal(new[] { moved.Id, added.Id }.Order(), saved.Plannings.Select(p => p.Id).Order());
                Assert.Equal(new TimeSlot(day, day.AddDays(2), true), saved.FindPlanning(moved.Id)!.Slot);
                Assert.Equal(
                    new TimeSlot(PlannedStart.AddDays(7), PlannedStart.AddDays(7).AddHours(3), false),
                    saved.FindPlanning(added.Id)!.Slot);
            }
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }
}
