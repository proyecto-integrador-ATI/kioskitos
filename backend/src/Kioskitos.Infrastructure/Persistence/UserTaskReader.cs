using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Kioskitos.Infrastructure.Persistence;

public sealed class UserTaskReader(AppDbContext db) : IUserTaskReader
{
    private static readonly ProjectStatus[] ClosedStatuses = [ProjectStatus.Finished, ProjectStatus.Discarded];

    public async Task<IReadOnlyList<UserTaskDto>> ListAsync(
        Guid userId, UserTaskFilter filter, CancellationToken ct)
    {
        // One query with joins, projected straight to the DTO: no tracking, no tags.
        var rows =
            from task in db.Tasks
            join stage in db.Stages on task.StageId equals stage.Id
            join project in db.Projects on stage.ProjectId equals project.Id
            join client in db.Clients on project.ClientId equals client.Id
            where project.UserId == userId
            select new { task, stage, project, client };

        if (filter.Kind == UserTaskListKind.Planned)
        {
            // One row per planned block: a task planned on several days shows up once for each.
            // Overlap with [From, To): a block that started before the window but ends inside it counts.
            return await (
                    from r in rows
                    join planning in db.TaskPlannings on r.task.Id equals planning.TaskId
                    where planning.Slot.StartsAt < filter.To && planning.Slot.EndsAt > filter.From
                    select new UserTaskDto(
                        r.task.Id,
                        r.task.Name,
                        r.project.Id,
                        r.project.Name,
                        r.client.Name,
                        r.stage.IsGeneric ? null : r.stage.Id,
                        r.stage.IsGeneric ? null : r.stage.StageName!.Name,
                        r.task.Status,
                        r.task.Priority,
                        r.task.DueDate,
                        planning.Slot.StartsAt,
                        planning.Slot.EndsAt,
                        planning.Id,
                        planning.Slot.IsAllDay,
                        r.task.EstimatedHours))
                .ToListAsync(ct);
        }

        var pending = rows.Where(r =>
            !ClosedStatuses.Contains(r.task.Status) && !ClosedStatuses.Contains(r.project.Status));

        if (filter.Kind == UserTaskListKind.Unplanned)
        {
            // A block that ended before Since is in the past, so the task is waiting to be planned again.
            pending = pending.Where(r =>
                !db.TaskPlannings.Any(p => p.TaskId == r.task.Id && p.Slot.EndsAt > filter.Since));
        }

        return await pending
            .Select(r => new UserTaskDto(
                r.task.Id,
                r.task.Name,
                r.project.Id,
                r.project.Name,
                r.client.Name,
                r.stage.IsGeneric ? null : r.stage.Id,
                r.stage.IsGeneric ? null : r.stage.StageName!.Name,
                r.task.Status,
                r.task.Priority,
                r.task.DueDate,
                null,
                null,
                null,
                false,
                r.task.EstimatedHours))
            .ToListAsync(ct);
    }
}
