using Kioskitos.Application.Events;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Kioskitos.API.Tests;

/// <summary>Checks deleting events against the real database, including requests that race with it.</summary>
public sealed class DeleteEventDatabaseTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    private static readonly DateTime Start = new(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);

    [RequiresDatabaseFact]
    public async Task Delete_SyncedEvent_RemovesItFromTheDatabase()
    {
        var (user, calendarEvent) = await SeedSyncedEventAsync();
        try
        {
            var result = await DeleteAsync(user, calendarEvent, new FakeGoogleCalendarEventDeleter());

            Assert.True(result.Succeeded);
            Assert.Null(await FindAsync(user, calendarEvent));
        }
        finally
        {
            await CleanUpAsync(user);
        }
    }

    [RequiresDatabaseFact]
    public async Task Delete_WhenEditedWhileGoogleIsCalled_KeepsTheEditedEvent()
    {
        var (user, calendarEvent) = await SeedSyncedEventAsync();
        try
        {
            var google = new FakeGoogleCalendarEventDeleter
            {
                BeforeAnswer = async () =>
                {
                    using var scope = factory.Services.CreateScope();
                    await scope.ServiceProvider.GetRequiredService<AppDbContext>().Events
                        .Where(e => e.Id == calendarEvent.Id)
                        .ExecuteUpdateAsync(s => s.SetProperty(e => e.Title, "Edited"));
                }
            };

            var result = await DeleteAsync(user, calendarEvent, google);

            Assert.Equal(DeleteEventError.EventChanged, result.Error);
            Assert.Equal("Edited", (await FindAsync(user, calendarEvent))?.Title);
        }
        finally
        {
            await CleanUpAsync(user);
        }
    }

    [RequiresDatabaseFact]
    public async Task Delete_WhenDeletedWhileGoogleIsCalled_Succeeds()
    {
        var (user, calendarEvent) = await SeedSyncedEventAsync();
        try
        {
            var google = new FakeGoogleCalendarEventDeleter
            {
                BeforeAnswer = async () =>
                {
                    using var scope = factory.Services.CreateScope();
                    await scope.ServiceProvider.GetRequiredService<AppDbContext>().Events
                        .Where(e => e.Id == calendarEvent.Id)
                        .ExecuteDeleteAsync();
                }
            };

            var result = await DeleteAsync(user, calendarEvent, google);

            Assert.True(result.Succeeded);
            Assert.Null(await FindAsync(user, calendarEvent));
        }
        finally
        {
            await CleanUpAsync(user);
        }
    }

    private async Task<(User User, CalendarEvent Event)> SeedSyncedEventAsync()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "events-delete@example.com", "Db User");
        var calendarEvent = new CalendarEvent(user.Id, "Entrega", null, Start, Start.AddHours(1), false, null);
        calendarEvent.MarkSynced("google-id");

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Users.Add(user);
        db.Events.Add(calendarEvent);
        await db.SaveChangesAsync();

        return (user, calendarEvent);
    }

    private async Task<DeleteEventResult> DeleteAsync(User user, CalendarEvent calendarEvent, FakeGoogleCalendarEventDeleter google)
    {
        var connections = new InMemoryConnectionRepository();
        connections.Connect(user.Id);

        using var scope = factory.Services.CreateScope();
        var service = new DeleteEventService(
            new CalendarEventRepository(scope.ServiceProvider.GetRequiredService<AppDbContext>()),
            connections,
            new PrefixTokenProtector(),
            google);

        return await service.DeleteAsync(user.Id, calendarEvent.Id, CancellationToken.None);
    }

    private async Task<CalendarEvent?> FindAsync(User user, CalendarEvent calendarEvent)
    {
        using var scope = factory.Services.CreateScope();
        return await new CalendarEventRepository(scope.ServiceProvider.GetRequiredService<AppDbContext>())
            .GetByIdAsync(user.Id, calendarEvent.Id, CancellationToken.None);
    }

    private async Task CleanUpAsync(User user)
    {
        using var scope = factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>()
            .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
    }
}
