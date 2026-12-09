using Kioskitos.Application.Events;
using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Kioskitos.Infrastructure.Persistence;

public sealed class EventLinkResolver(AppDbContext db) : IEventLinkResolver
{
    public async Task<IReadOnlyDictionary<EventLink, EventLinkInfo>> ResolveAsync(
        Guid userId, IReadOnlyCollection<EventLink> links, CancellationToken ct)
    {
        var resolved = new Dictionary<EventLink, EventLinkInfo>();

        // One query per kind of entity that appears in the links.
        foreach (var type in links.Select(l => l.Type).Distinct())
        {
            var ids = links.Where(l => l.Type == type).Select(l => l.Id).Distinct().ToList();
            foreach (var row in await Query(userId, type, ids).ToListAsync(ct))
            {
                resolved[new EventLink(type, row.Id)] = new EventLinkInfo(row.Name, row.ProjectId);
            }
        }

        return resolved;
    }

    private IQueryable<LinkRow> Query(Guid userId, EventLinkType type, List<Guid> ids) => type switch
    {
        EventLinkType.Client =>
            from c in db.Clients.AsNoTracking()
            where ids.Contains(c.Id) && c.UserId == userId
            select new LinkRow(c.Id, c.Name, null),

        EventLinkType.Project =>
            from p in db.Projects.AsNoTracking()
            where ids.Contains(p.Id) && p.UserId == userId
            select new LinkRow(p.Id, p.Name, p.Id),

        // Stage names repeat across projects ("Design"), so the project goes first. The generic
        // stage is never exposed, so it cannot be linked.
        EventLinkType.Stage =>
            from s in db.Stages.AsNoTracking()
            join p in db.Projects on s.ProjectId equals p.Id
            where ids.Contains(s.Id) && !s.IsGeneric && p.UserId == userId
            select new LinkRow(s.Id, p.Name + " / " + s.StageName!.Name, p.Id),

        // A task has no user of its own: ownership comes from the project of its stage.
        EventLinkType.Task =>
            from t in db.Tasks.AsNoTracking()
            join s in db.Stages on t.StageId equals s.Id
            join p in db.Projects on s.ProjectId equals p.Id
            where ids.Contains(t.Id) && p.UserId == userId
            select new LinkRow(t.Id, t.Name, p.Id),

        _ => throw new ArgumentOutOfRangeException(nameof(type), type, "Invalid link type.")
    };

    private sealed record LinkRow(Guid Id, string Name, Guid? ProjectId);
}
