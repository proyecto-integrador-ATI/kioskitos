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

            Assert.Equal("Luna Café", await resolver.ResolveNameAsync(user.Id, new(EventLinkType.Client, client.Id), ct));
            Assert.Equal("Website", await resolver.ResolveNameAsync(user.Id, new(EventLinkType.Project, project.Id), ct));
            Assert.Equal("Website / Design", await resolver.ResolveNameAsync(user.Id, new(EventLinkType.Stage, stage.Id), ct));
            Assert.Equal("Wireframes", await resolver.ResolveNameAsync(user.Id, new(EventLinkType.Task, task.Id), ct));

            // Another user's entities and the hidden generic stage cannot be linked.
            Assert.Null(await resolver.ResolveNameAsync(user.Id, new(EventLinkType.Client, foreignClient.Id), ct));
            Assert.Null(await resolver.ResolveNameAsync(user.Id, new(EventLinkType.Project, foreignProject.Id), ct));
            Assert.Null(await resolver.ResolveNameAsync(user.Id, new(EventLinkType.Stage, simpleProject.Stages.Single().Id), ct));
            Assert.Null(await resolver.ResolveNameAsync(otherUser.Id, new(EventLinkType.Task, task.Id), ct));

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
