using Kioskitos.Application.Common;
using Kioskitos.Application.Projects;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectTasks;

/// <summary>
/// Dates of a planned block. For all-day blocks StartsAt and EndsAt carry dates at 00:00 UTC,
/// EndsAt is exclusive and optional (one day by default). Timed blocks need an EndsAt after StartsAt.
/// </summary>
public sealed record PlanTaskCommand(DateTimeOffset StartsAt, DateTimeOffset? EndsAt, bool IsAllDay);

public enum TaskPlanningError
{
    InvalidSlot,
    TaskNotFound
}

public sealed record TaskPlanningResult(TaskPlanningDto? Planning, TaskPlanningError? Error)
{
    public bool Succeeded => Error is null;

    public static TaskPlanningResult Success(TaskPlanningDto planning) => new(planning, null);
    public static TaskPlanningResult Failure(TaskPlanningError error) => new(null, error);
}

/// <summary>
/// Plans tasks in blocks of time. Planning lives only in Kioskitos: it does not touch the task's
/// status or due date and is never sent to Google Calendar, so this service has no calendar gateway.
/// </summary>
public sealed class TaskPlanningService(
    IProjectTaskRepository tasks,
    IProjectRepository projects)
{
    /// <summary>
    /// Adds a block to the task, keeping the ones it already has. A task of another user, or of
    /// another project, is reported as TaskNotFound so its existence is not revealed.
    /// </summary>
    public async Task<TaskPlanningResult> PlanAsync(
        Guid userId, Guid projectId, Guid taskId, PlanTaskCommand command, CancellationToken ct)
    {
        var slot = TimeSlotInput.ToSlot(command.StartsAt, command.EndsAt, command.IsAllDay);
        if (slot is null)
        {
            return TaskPlanningResult.Failure(TaskPlanningError.InvalidSlot);
        }

        var task = await FindInProjectAsync(userId, projectId, taskId, ct);
        if (task is null)
        {
            return TaskPlanningResult.Failure(TaskPlanningError.TaskNotFound);
        }

        var planning = task.Plan(slot);
        await tasks.SaveChangesAsync(ct);

        return TaskPlanningResult.Success(planning.ToDto());
    }

    // The task must be in one of the stages of that project of the user.
    private async Task<ProjectTask?> FindInProjectAsync(
        Guid userId, Guid projectId, Guid taskId, CancellationToken ct)
    {
        var project = await projects.GetByIdAsync(userId, projectId, ct);
        if (project is null)
        {
            return null;
        }

        var task = await tasks.FindForUpdateAsync(userId, taskId, ct);
        return task is not null && project.Stages.Any(s => s.Id == task.StageId) ? task : null;
    }
}
