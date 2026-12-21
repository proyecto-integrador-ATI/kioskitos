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

        if (filter.UnplannedOnly)
        {
            rows = rows.Where(r =>
                r.task.PlannedStart == null
                && !ClosedStatuses.Contains(r.task.Status)
                && !ClosedStatuses.Contains(r.project.Status));
        }
        else
        {
            // Overlap with [From, To): a task that started before the window but ends inside it counts.
            rows = rows.Where(r => r.task.PlannedStart < filter.To && r.task.PlannedEnd > filter.From);
        }

        return await rows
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
                r.task.PlannedStart,
                r.task.PlannedEnd))
            .ToListAsync(ct);
    }
}
