using Kioskitos.Application.Events;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Kioskitos.API.Tests;

/// <summary>Checks the event persistence against the real database: link names, ownership and ON DELETE SET NULL.</summary>
public sealed class EventsDatabaseTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    private static readonly DateTime Start = new(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);

    [RequiresDatabaseFact]
    public async Task LinkResolverAndRepository_OnlySeeTheUsersEntities()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "events-db@example.com", "Db User");
        var otherUser = new User($"sub-{Guid.NewGuid()}", "events-other@example.com", "Other");
        var client = new Client(user.Id, "Luna Café", null, null);
        client.AddContact("Ana", "ana@luna.com", "099123456");
        var foreignClient = new Client(otherUser.Id, "Foreign", null, null);
        foreignClient.AddContact("Bob", "bob@foreign.com", "099654321");

        var project = new Project(user.Id, client.Id, "Website", null, null, null, true, null);
        project.AddStage(new StageName(user.Id, "Design"));
        var stage = project.Stages.Single();
        var simpleProject = new Project(user.Id, client.Id, "Logo", null, null, null, false, null);
        var task = new ProjectTask(stage.Id, "Wireframes", null, null, null, false, null);
        var foreignProject = new Project(otherUser.Id, foreignClient.Id, "Nope", null, null, null, false, null);

        var calendarEvent = new CalendarEvent(
            user.Id, "Entrega", null, Start, Start.AddHours(1), false, new EventLink(EventLinkType.Task, task.Id));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.AddRange(user, otherUser);
            db.Clients.AddRange(client, foreignClient);
            db.Projects.AddRange(project, simpleProject, foreignProject);
            db.Tasks.Add(task);
            db.Events.Add(calendarEvent);
            await db.SaveChangesAsync();
        }

        try
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var resolver = new EventLinkResolver(db);
            var repository = new CalendarEventRepository(db);
            var ct = CancellationToken.None;

            var resolved = await resolver.ResolveAsync(user.Id,
            [
                new(EventLinkType.Client, client.Id),
                new(EventLinkType.Project, project.Id),
                new(EventLinkType.Stage, stage.Id),
                new(EventLinkType.Task, task.Id),
                // Another user's entities and the hidden generic stage cannot be linked.
                new(EventLinkType.Client, foreignClient.Id),
                new(EventLinkType.Project, foreignProject.Id),
                new(EventLinkType.Stage, simpleProject.Stages.Single().Id)
            ], ct);

            Assert.Equal(4, resolved.Count);
            Assert.Equal(new EventLinkInfo("Luna Café", null), resolved[new(EventLinkType.Client, client.Id)]);
            Assert.Equal(new EventLinkInfo("Website", project.Id), resolved[new(EventLinkType.Project, project.Id)]);
            Assert.Equal(new EventLinkInfo("Website / Design", project.Id), resolved[new(EventLinkType.Stage, stage.Id)]);
            Assert.Equal(new EventLinkInfo("Wireframes", project.Id), resolved[new(EventLinkType.Task, task.Id)]);
            Assert.Empty(await resolver.ResolveAsync(otherUser.Id, [new(EventLinkType.Task, task.Id)], ct));

            var saved = await repository.GetByIdAsync(user.Id, calendarEvent.Id, ct);
            Assert.NotNull(saved);
            Assert.Equal(DateTimeKind.Utc, saved.StartsAt.Kind);
            Assert.Equal(EventSyncStatus.Pending, saved.SyncStatus);
            Assert.Null(await repository.GetByIdAsync(otherUser.Id, calendarEvent.Id, ct));

            // Deleting the linked task keeps the event, unlinked.
            await db.Tasks.Where(t => t.Id == task.Id).ExecuteDeleteAsync(ct);
            var unlinked = await repository.GetByIdAsync(user.Id, calendarEvent.Id, ct);
            Assert.NotNull(unlinked);
            Assert.Null(unlinked.Link);
        }
        finally
        {
            // Deleting the users cascades to clients, projects, stages, tasks and events.
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id || u.Id == otherUser.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task List_ByEntity_IncludesTheEventsOfTheEntitiesBelowIt()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "events-list@example.com", "Db User");
        var client = new Client(user.Id, "Luna Café", null, null);
        client.AddContact("Ana", "ana@luna.com", "099123456");
        var otherClient = new Client(user.Id, "Acme", null, null);
        otherClient.AddContact("Bob", "bob@acme.com", "099654321");

        var project = new Project(user.Id, client.Id, "Website", null, null, null, true, null);
        project.AddStage(new StageName(user.Id, "Design"));
        project.AddStage(new StageName(user.Id, "Development"));
        var design = project.Stages.Single(s => s.StageName!.Name == "Design");
        var development = project.Stages.Single(s => s.StageName!.Name == "Development");
        var wireframes = new ProjectTask(design.Id, "Wireframes", null, null, null, false, null);
        var simpleProject = new Project(user.Id, client.Id, "Logo", null, null, null, false, null);
        var logoTask = new ProjectTask(simpleProject.Stages.Single().Id, "Sketch", null, null, null, false, null);
        var otherProject = new Project(user.Id, otherClient.Id, "App", null, null, null, false, null);

        CalendarEvent Event(string title, int day, EventLinkType? type = null, Guid? id = null) => new(
            user.Id, title, null, Start.AddDays(day), Start.AddDays(day).AddHours(1), false,
            type is { } t ? new EventLink(t, id!.Value) : null);

        var events = new[]
        {
            Event("Discovery", 0, EventLinkType.Client, client.Id),
            Event("Kickoff", 1, EventLinkType.Project, project.Id),
            Event("Design review", 2, EventLinkType.Stage, design.Id),
            Event("Wireframes due", 3, EventLinkType.Task, wireframes.Id),
            Event("Dev review", 4, EventLinkType.Stage, development.Id),
            Event("Sketch due", 5, EventLinkType.Task, logoTask.Id),
            Event("Other client", 6, EventLinkType.Project, otherProject.Id),
            Event("Unlinked", 7)
        };

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Clients.AddRange(client, otherClient);
            db.Projects.AddRange(project, simpleProject, otherProject);
            db.Tasks.AddRange(wireframes, logoTask);
            db.Events.AddRange(events);
            await db.SaveChangesAsync();
        }

        try
        {
            using var scope = factory.Services.CreateScope();
            var repository = new CalendarEventRepository(scope.ServiceProvider.GetRequiredService<AppDbContext>());

            async Task<string[]> Titles(EventLinkType type, Guid id, DateTime? from = null) =>
                (await repository.ListAsync(user.Id, new EventListFilter(from, null, new(type, id), 100), CancellationToken.None))
                .Select(e => e.Title).ToArray();

            Assert.Equal(
                ["Discovery", "Kickoff", "Design review", "Wireframes due", "Dev review", "Sketch due"],
                await Titles(EventLinkType.Client, client.Id));
            Assert.Equal(
                ["Kickoff", "Design review", "Wireframes due", "Dev review"],
                await Titles(EventLinkType.Project, project.Id));
            // A project without stages: the tasks of its generic stage count as the project's.
            Assert.Equal(["Sketch due"], await Titles(EventLinkType.Project, simpleProject.Id));
            Assert.Equal(["Design review", "Wireframes due"], await Titles(EventLinkType.Stage, design.Id));
            Assert.Equal(["Wireframes due"], await Titles(EventLinkType.Task, wireframes.Id));

            // The range keeps the events that end after From.
            Assert.Equal(["Wireframes due", "Dev review"], await Titles(EventLinkType.Project, project.Id, Start.AddDays(3)));

            var all = await repository.ListAsync(user.Id, new EventListFilter(null, Start.AddDays(2), null, 100), CancellationToken.None);
            Assert.Equal(["Discovery", "Kickoff"], all.Select(e => e.Title));
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task Sync_WhenAnotherRetrySyncedFirst_DoesNotOverwriteIt()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "events-sync@example.com", "Db User");
        var calendarEvent = new CalendarEvent(user.Id, "Entrega", null, Start, Start.AddHours(1), false, null);
        calendarEvent.MarkPending(EventSyncError.NotConnected);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Events.Add(calendarEvent);
            await db.SaveChangesAsync();
        }

        try
        {
            var ct = CancellationToken.None;
            var connections = new InMemoryConnectionRepository();
            connections.Connect(user.Id);

            SyncEventService Service(IServiceScope scope, IGoogleCalendarEventGateway google)
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                return new(new CalendarEventRepository(db), new EventLinkResolver(db),
                    new GoogleEventSynchronizer(connections, new PrefixTokenProtector(), google));
            }

            using var firstScope = factory.Services.CreateScope();
            using var secondScope = factory.Services.CreateScope();

            // The first retry fails, but only after a second one synced the event.
            var slowGoogle = new CallbackGateway(async () =>
            {
                await Service(secondScope, new FakeGoogleCalendarEventGateway()).SyncAsync(user.Id, calendarEvent.Id, ct);
                return GoogleEventInsertResult.Failed(GoogleEventInsertStatus.Unavailable);
            });

            var result = await Service(firstScope, slowGoogle).SyncAsync(user.Id, calendarEvent.Id, ct);

            Assert.Equal(EventSyncStatus.Synced, result.Event!.SyncStatus);
            Assert.Null(result.Event.SyncError);

            using var checkScope = factory.Services.CreateScope();
            var stored = await new CalendarEventRepository(checkScope.ServiceProvider.GetRequiredService<AppDbContext>())
                .GetByIdAsync(user.Id, calendarEvent.Id, ct);
            Assert.Equal(EventSyncStatus.Synced, stored!.SyncStatus);
            Assert.Null(stored.SyncError);
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    private sealed class CallbackGateway(Func<Task<GoogleEventInsertResult>> insert) : IGoogleCalendarEventGateway
    {
        public Task<GoogleEventInsertResult> InsertEventAsync(string refreshToken, GoogleEventData data, CancellationToken ct) =>
            insert();

        public Task<GoogleEventUpdateStatus> UpdateEventAsync(string refreshToken, GoogleEventData data, CancellationToken ct) =>
            throw new NotSupportedException();
    }

    [RequiresDatabaseFact]
    public async Task Update_ChangingTheLinkKind_ReplacesTheLinkAndKeepsTheGoogleId()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "events-update@example.com", "Db User");
        var client = new Client(user.Id, "Luna Café", null, null);
        client.AddContact("Ana", "ana@luna.com", "099123456");
        var project = new Project(user.Id, client.Id, "Website", null, null, null, true, null);
        project.AddStage(new StageName(user.Id, "Design"));
        var task = new ProjectTask(project.Stages.Single().Id, "Wireframes", null, null, null, false, null);
        var calendarEvent = new CalendarEvent(
            user.Id, "Entrega", null, Start, Start.AddHours(1), false, new EventLink(EventLinkType.Task, task.Id));
        calendarEvent.MarkSynced("google-id");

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
            var ct = CancellationToken.None;
            var connections = new InMemoryConnectionRepository();
            connections.Connect(user.Id);
            var google = new FakeGoogleCalendarEventGateway();

            using (var scope = factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var service = new UpdateEventService(new CalendarEventRepository(db), new EventLinkResolver(db),
                    new GoogleEventSynchronizer(connections, new PrefixTokenProtector(), google));

                var result = await service.UpdateAsync(user.Id, calendarEvent.Id, new UpdateEventCommand(
                    "Reunión", null, Start, Start.AddHours(2), false, true,
                    new EventLink(EventLinkType.Client, client.Id)), ct);

                Assert.True(result.Succeeded);
                Assert.Equal("Reunión · Luna Café", Assert.Single(google.Updated).Data.Summary);
            }

            using var checkScope = factory.Services.CreateScope();
            var stored = await new CalendarEventRepository(checkScope.ServiceProvider.GetRequiredService<AppDbContext>())
                .GetByIdAsync(user.Id, calendarEvent.Id, ct);
            Assert.Equal("Reunión", stored!.Title);
            Assert.Equal(client.Id, stored.ClientId);
            Assert.Null(stored.TaskId);
            Assert.True(stored.IsDone);
            Assert.Equal(Start.AddHours(2), stored.EndsAt);
            Assert.Equal("google-id", stored.GoogleEventId);
            Assert.Equal(EventSyncStatus.Synced, stored.SyncStatus);
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task CheckConstraint_RejectsMoreThanOneLink()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "events-check@example.com", "Db User");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var project = new Project(user.Id, client.Id, "App", null, null, null, false, null);
        var calendarEvent = new CalendarEvent(
            user.Id, "Entrega", null, Start, Start.AddHours(1), false, new EventLink(EventLinkType.Client, client.Id));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Clients.Add(client);
            db.Projects.Add(project);
            db.Events.Add(calendarEvent);
            await db.SaveChangesAsync();
        }

        try
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            // The domain never does this; the constraint protects against other writers.
            await Assert.ThrowsAnyAsync<Exception>(() => db.Events
                .Where(e => e.Id == calendarEvent.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(e => e.ProjectId, project.Id)));
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }
}
