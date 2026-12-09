using Kioskitos.Application.Events;
using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Kioskitos.Infrastructure.Persistence;

public sealed class EventLinkResolver(AppDbContext db) : IEventLinkResolver
{
    public Task<string?> ResolveNameAsync(Guid userId, EventLink link, CancellationToken ct) => link.Type switch
    {
        EventLinkType.Client => db.Clients.AsNoTracking()
            .Where(c => c.Id == link.Id && c.UserId == userId)
            .Select(c => c.Name)
            .FirstOrDefaultAsync(ct),

        EventLinkType.Project => db.Projects.AsNoTracking()
            .Where(p => p.Id == link.Id && p.UserId == userId)
            .Select(p => p.Name)
            .FirstOrDefaultAsync(ct),

        // Stage names repeat across projects ("Design"), so the project goes first. The generic
        // stage is never exposed, so it cannot be linked.
        EventLinkType.Stage => (
                from s in db.Stages.AsNoTracking()
                join p in db.Projects on s.ProjectId equals p.Id
                where s.Id == link.Id && !s.IsGeneric && p.UserId == userId
                select p.Name + " / " + s.StageName!.Name)
            .FirstOrDefaultAsync(ct),

        // A task has no user of its own: ownership comes from the project of its stage.
        EventLinkType.Task => (
                from t in db.Tasks.AsNoTracking()
                join s in db.Stages on t.StageId equals s.Id
                join p in db.Projects on s.ProjectId equals p.Id
                where t.Id == link.Id && p.UserId == userId
                select t.Name)
            .FirstOrDefaultAsync(ct),

        _ => Task.FromResult<string?>(null)
    };
}
