using Kioskitos.Application.Events;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

/// <summary>In-memory event store. Added events are only visible after SaveChanges, like EF.</summary>
internal sealed class InMemoryCalendarEventRepository : ICalendarEventRepository
{
    private readonly List<CalendarEvent> _pending = [];

    public List<CalendarEvent> Saved { get; } = [];
    public int SaveChangesCalls { get; private set; }

    public Task AddAsync(CalendarEvent calendarEvent, CancellationToken ct)
    {
        _pending.Add(calendarEvent);
        return Task.CompletedTask;
    }

    public Task<CalendarEvent?> GetByIdAsync(Guid userId, Guid eventId, CancellationToken ct) =>
        Task.FromResult(Saved.FirstOrDefault(e => e.Id == eventId && e.UserId == userId));

    // Saved events are the same instances, so changes to them are "tracked" already.
    public Task<CalendarEvent?> FindForUpdateAsync(Guid userId, Guid eventId, CancellationToken ct) =>
        GetByIdAsync(userId, eventId, ct);

    // Conflicts between concurrent requests are covered by the database tests.
    public async Task<bool> TrySaveChangesAsync(CancellationToken ct)
    {
        await SaveChangesAsync(ct);
        return true;
    }

    public Task SaveChangesAsync(CancellationToken ct)
    {
        SaveChangesCalls++;
        Saved.AddRange(_pending);
        _pending.Clear();
        return Task.CompletedTask;
    }
}

/// <summary>Resolves only the links registered with <see cref="Add"/>, for their owner.</summary>
internal sealed class FakeEventLinkResolver : IEventLinkResolver
{
    private readonly Dictionary<(Guid UserId, EventLink Link), string> _names = [];

    public EventLink Add(Guid userId, EventLinkType type, string name)
    {
        var link = new EventLink(type, Guid.NewGuid());
        _names[(userId, link)] = name;
        return link;
    }

    public Task<string?> ResolveNameAsync(Guid userId, EventLink link, CancellationToken ct) =>
        Task.FromResult(_names.GetValueOrDefault((userId, link)));
}

/// <summary>Records the inserted events and answers with <see cref="NextStatus"/>.</summary>
internal sealed class FakeGoogleCalendarEventGateway : IGoogleCalendarEventGateway
{
    public GoogleEventInsertStatus NextStatus { get; set; } = GoogleEventInsertStatus.Created;
    public List<(string RefreshToken, GoogleEventData Data)> Inserted { get; } = [];

    public Task<GoogleEventInsertResult> InsertEventAsync(
        string refreshToken, GoogleEventData data, CancellationToken ct)
    {
        Inserted.Add((refreshToken, data));
        return Task.FromResult(NextStatus == GoogleEventInsertStatus.Created
            ? GoogleEventInsertResult.Created(data.EventId)
            : GoogleEventInsertResult.Failed(NextStatus));
    }
}

internal sealed class PrefixTokenProtector : ITokenProtector
{
    public string Protect(string plainText) => $"protected:{plainText}";
    public string Unprotect(string protectedText) => protectedText["protected:".Length..];
}

internal sealed class InMemoryConnectionRepository : IGoogleCalendarConnectionRepository
{
    public List<GoogleCalendarConnection> Saved { get; } = [];

    public GoogleCalendarConnection Connect(Guid userId, string calendarId = "kioskitos-calendar-id")
    {
        var connection = new GoogleCalendarConnection(
            userId, "protected:refresh-token", calendarId, GoogleCalendarScopes.AppCreated);
        Saved.Add(connection);
        return connection;
    }

    public Task<GoogleCalendarConnection?> GetByUserIdAsync(Guid userId, CancellationToken ct) =>
        Task.FromResult(Saved.FirstOrDefault(c => c.UserId == userId));

    public Task AddAsync(GoogleCalendarConnection connection, CancellationToken ct)
    {
        Saved.Add(connection);
        return Task.CompletedTask;
    }

    public Task SaveChangesAsync(CancellationToken ct) => Task.CompletedTask;
}
