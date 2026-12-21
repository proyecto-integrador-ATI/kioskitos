using Kioskitos.Application.Events;
using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Kioskitos.Infrastructure.Persistence;

public sealed class CalendarEventRepository(AppDbContext db) : ICalendarEventRepository
{
    public async Task AddAsync(CalendarEvent calendarEvent, CancellationToken ct) =>
        await db.Events.AddAsync(calendarEvent, ct);

    public void Remove(CalendarEvent calendarEvent) =>
        db.Events.Remove(calendarEvent);

    public Task<CalendarEvent?> GetByIdAsync(Guid userId, Guid eventId, CancellationToken ct) =>
        db.Events.AsNoTracking().FirstOrDefaultAsync(e => e.Id == eventId && e.UserId == userId, ct);

    public Task<CalendarEvent?> FindForUpdateAsync(Guid userId, Guid eventId, CancellationToken ct) =>
        db.Events.FirstOrDefaultAsync(e => e.Id == eventId && e.UserId == userId, ct);

    public async Task<IReadOnlyList<CalendarEvent>> ListAsync(
        Guid userId, EventListFilter filter, CancellationToken ct)
    {
        var query = db.Events.AsNoTracking().Where(e => e.UserId == userId);

        // Overlaps the range: an event that started before From but has not ended yet is included.
        if (filter.From is { } from) query = query.Where(e => e.EndsAt > from);
        if (filter.To is { } to) query = query.Where(e => e.StartsAt < to);
        if (filter.Link is { } link) query = LinkedTo(query, link);

        return await query
            .OrderBy(e => e.StartsAt)
            .ThenBy(e => e.CreatedAt)
            .Take(filter.Limit)
            .ToListAsync(ct);
    }

    public Task SaveChangesAsync(CancellationToken ct) =>
        db.SaveChangesAsync(ct);

    public async Task<bool> TrySaveChangesAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            db.ChangeTracker.Clear();
            return false;
        }
    }

    /// <summary>
    /// Events linked to the entity or to any entity below it. Each level is the children of the
    /// previous one: a client's projects, their stages, their tasks. For a stage, the levels above
    /// it are empty and the walk starts at the stage itself.
    /// </summary>
    private IQueryable<CalendarEvent> LinkedTo(IQueryable<CalendarEvent> query, EventLink link)
    {
        var clientId = link.Type == EventLinkType.Client ? link.Id : (Guid?)null;

        var projectIds = link.Type switch
        {
            EventLinkType.Client => db.Projects.Where(p => p.ClientId == link.Id).Select(p => p.Id),
            EventLinkType.Project => db.Projects.Where(p => p.Id == link.Id).Select(p => p.Id),
            _ => db.Projects.Where(_ => false).Select(p => p.Id)
        };
        var stageIds = link.Type == EventLinkType.Stage
            ? db.Stages.Where(s => s.Id == link.Id).Select(s => s.Id)
            : db.Stages.Where(s => projectIds.Contains(s.ProjectId)).Select(s => s.Id);
        var taskIds = link.Type == EventLinkType.Task
            ? db.Tasks.Where(t => t.Id == link.Id).Select(t => t.Id)
            : db.Tasks.Where(t => stageIds.Contains(t.StageId)).Select(t => t.Id);

        return query.Where(e =>
            (clientId != null && e.ClientId == clientId)
            || (e.ProjectId != null && projectIds.Contains(e.ProjectId.Value))
            || (e.StageId != null && stageIds.Contains(e.StageId.Value))
            || (e.TaskId != null && taskIds.Contains(e.TaskId.Value)));
    }
}
