using Kioskitos.Application.ProjectProgress;
using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Kioskitos.Infrastructure.Persistence;

public sealed class ProjectProgressReader(AppDbContext db) : IProjectProgressReader
{
    private static readonly ProjectStatus[] ClosedStatuses = [ProjectStatus.Finished, ProjectStatus.Discarded];

    public async Task<ProjectProgressData?> ReadAsync(
        Guid userId, Guid projectId, int upcomingLimit, CancellationToken ct)
    {
        if (!await db.Projects.AsNoTracking().AnyAsync(p => p.Id == projectId && p.UserId == userId, ct))
        {
            return null;
        }

        var stages = await db.Stages.AsNoTracking()
            .Where(s => s.ProjectId == projectId && !s.IsGeneric)
            .Select(s => new StageRow(s.Id, s.StageName!.Name, s.Position, s.Status))
            .ToListAsync(ct);

        // Tasks only know their stage, so the project is reached by joining the stages.
        var tasks =
            from task in db.Tasks.AsNoTracking()
            join stage in db.Stages on task.StageId equals stage.Id
            where stage.ProjectId == projectId
            select new { task, stage };

        var counts = await tasks
            .GroupBy(r => new { r.task.StageId, r.task.Status })
            .Select(g => new TaskCountRow(g.Key.StageId, g.Key.Status, g.Count()))
            .ToListAsync(ct);

        var upcoming = await tasks
            .Where(r => r.task.DueDate != null && !ClosedStatuses.Contains(r.task.Status))
            .OrderBy(r => r.task.DueDate)
            .ThenBy(r => r.task.CreatedAt)
            .ThenBy(r => r.task.Id)
            .Take(upcomingLimit)
            .Select(r => new UpcomingTaskDto(
                r.task.Id,
                r.task.Name,
                r.stage.IsGeneric ? null : r.stage.StageName!.Name,
                r.task.DueDate!.Value))
            .ToListAsync(ct);

        return new ProjectProgressData(stages, counts, upcoming);
    }
}
