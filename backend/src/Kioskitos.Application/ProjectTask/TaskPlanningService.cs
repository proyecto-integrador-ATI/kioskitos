using Kioskitos.Application.Common;
using Kioskitos.Application.Projects;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectTasks;

/// <summary>
/// Dates of a planned block, new or moved. For all-day blocks StartsAt and EndsAt carry dates at 00:00 UTC,
/// EndsAt is exclusive and optional (one day by default). Timed blocks need an EndsAt after StartsAt.
/// </summary>
public sealed record PlanTaskCommand(DateTimeOffset StartsAt, DateTimeOffset? EndsAt, bool IsAllDay);

public enum TaskPlanningError
{
    InvalidSlot,
    TaskNotFound,
    PlanningNotFound
}

public sealed record TaskPlanningResult(TaskPlanningDto? Planning, TaskPlanningError? Error)
{
    public bool Succeeded => Error is null;

    public static TaskPlanningResult Success(TaskPlanningDto planning) => new(planning, null);

    /// <summary>For operations that leave no block to return, like removing one.</summary>
    public static TaskPlanningResult Success() => new(null, null);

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

        // Adding a block can only fail if the task was just deleted.
        return await tasks.TrySaveChangesAsync(ct)
            ? TaskPlanningResult.Success(planning.ToDto())
            : TaskPlanningResult.Failure(TaskPlanningError.TaskNotFound);
    }

    /// <summary>
    /// Moves one block of the task to new dates; the other blocks stay as they are. A block of
    /// another task is reported as PlanningNotFound, a task of another user as TaskNotFound.
    /// </summary>
    public async Task<TaskPlanningResult> RescheduleAsync(
        Guid userId, Guid projectId, Guid taskId, Guid planningId, PlanTaskCommand command, CancellationToken ct)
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

        var planning = task.FindPlanning(planningId);
        if (planning is null)
        {
            return TaskPlanningResult.Failure(TaskPlanningError.PlanningNotFound);
        }

        task.Reschedule(planningId, slot);

        return await tasks.TrySaveChangesAsync(ct)
            ? TaskPlanningResult.Success(planning.ToDto())
            : await RemovedMeanwhileAsync(userId, projectId, taskId, ct);
    }

    /// <summary>
    /// Removes one block of the task; the other blocks stay. Same not-found rules as
    /// <see cref="RescheduleAsync"/>.
    /// </summary>
    public async Task<TaskPlanningResult> RemoveAsync(
        Guid userId, Guid projectId, Guid taskId, Guid planningId, CancellationToken ct)
    {
        var task = await FindInProjectAsync(userId, projectId, taskId, ct);
        if (task is null)
        {
            return TaskPlanningResult.Failure(TaskPlanningError.TaskNotFound);
        }

        if (task.FindPlanning(planningId) is null)
        {
            return TaskPlanningResult.Failure(TaskPlanningError.PlanningNotFound);
        }

        task.RemovePlanning(planningId);

        return await tasks.TrySaveChangesAsync(ct)
            ? TaskPlanningResult.Success()
            : await RemovedMeanwhileAsync(userId, projectId, taskId, ct);
    }

    // Another request removed the block, or the whole task, between our read and our save.
    private async Task<TaskPlanningResult> RemovedMeanwhileAsync(
        Guid userId, Guid projectId, Guid taskId, CancellationToken ct) =>
        TaskPlanningResult.Failure(await FindInProjectAsync(userId, projectId, taskId, ct) is null
            ? TaskPlanningError.TaskNotFound
            : TaskPlanningError.PlanningNotFound);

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
