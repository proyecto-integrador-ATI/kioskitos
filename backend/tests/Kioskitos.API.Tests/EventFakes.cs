using Kioskitos.Application.Events;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

/// <summary>In-memory event store. Added events are only visible after SaveChanges, like EF.</summary>
internal sealed class InMemoryCalendarEventRepository : ICalendarEventRepository
{
    private readonly List<CalendarEvent> _pending = [];
    private readonly List<CalendarEvent> _removed = [];

    public List<CalendarEvent> Saved { get; } = [];
    public int SaveChangesCalls { get; private set; }

    public Task AddAsync(CalendarEvent calendarEvent, CancellationToken ct)
    {
        _pending.Add(calendarEvent);
        return Task.CompletedTask;
    }

    public void Remove(CalendarEvent calendarEvent) => _removed.Add(calendarEvent);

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

    /// <summary>
    /// Filters by range, limit and direct link. The events of the entities below a link are left
    /// to the database tests, since this store does not know the hierarchy.
    /// </summary>
    public Task<IReadOnlyList<CalendarEvent>> ListAsync(Guid userId, EventListFilter filter, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<CalendarEvent>>(Saved
            .Where(e => e.UserId == userId
                        && (filter.From is null || e.EndsAt > filter.From)
                        && (filter.To is null || e.StartsAt < filter.To)
                        && (filter.Link is null || e.Link == filter.Link))
            .OrderBy(e => e.StartsAt)
            .ThenBy(e => e.CreatedAt)
            .Take(filter.Limit)
            .ToList());

    public Task SaveChangesAsync(CancellationToken ct)
    {
        SaveChangesCalls++;
        Saved.AddRange(_pending);
        _pending.Clear();
        Saved.RemoveAll(_removed.Contains);
        _removed.Clear();
        return Task.CompletedTask;
    }
}

/// <summary>Resolves only the links registered with <see cref="Add"/>, for their owner.</summary>
internal sealed class FakeEventLinkResolver : IEventLinkResolver
{
    private readonly Dictionary<(Guid UserId, EventLink Link), EventLinkInfo> _infos = [];

    public EventLink Add(Guid userId, EventLinkType type, string name, Guid? projectId = null)
    {
        var link = new EventLink(type, Guid.NewGuid());
        _infos[(userId, link)] = new EventLinkInfo(name, projectId);
        return link;
    }

    public int Calls { get; private set; }

    public Task<IReadOnlyDictionary<EventLink, EventLinkInfo>> ResolveAsync(
        Guid userId, IReadOnlyCollection<EventLink> links, CancellationToken ct)
    {
        Calls++;
        return Task.FromResult<IReadOnlyDictionary<EventLink, EventLinkInfo>>(links
            .Where(l => _infos.ContainsKey((userId, l)))
            .Distinct()
            .ToDictionary(l => l, l => _infos[(userId, l)]));
    }
}

/// <summary>
/// Records the inserted and updated events and answers with <see cref="NextStatus"/> and
/// <see cref="NextUpdateStatus"/>.
/// </summary>
internal sealed class FakeGoogleCalendarEventGateway : IGoogleCalendarEventGateway
{
    public GoogleEventInsertStatus NextStatus { get; set; } = GoogleEventInsertStatus.Created;
    public GoogleEventUpdateStatus NextUpdateStatus { get; set; } = GoogleEventUpdateStatus.Updated;
    public List<(string RefreshToken, GoogleEventData Data)> Inserted { get; } = [];
    public List<(string RefreshToken, GoogleEventData Data)> Updated { get; } = [];

    public Task<GoogleEventInsertResult> InsertEventAsync(
        string refreshToken, GoogleEventData data, CancellationToken ct)
    {
        Inserted.Add((refreshToken, data));
        return Task.FromResult(NextStatus == GoogleEventInsertStatus.Created
            ? GoogleEventInsertResult.Created(data.EventId)
            : GoogleEventInsertResult.Failed(NextStatus));
    }

    public Task<GoogleEventUpdateStatus> UpdateEventAsync(
        string refreshToken, GoogleEventData data, CancellationToken ct)
    {
        Updated.Add((refreshToken, data));
        return Task.FromResult(NextUpdateStatus);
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
