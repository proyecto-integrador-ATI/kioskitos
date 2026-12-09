using Kioskitos.Application.Projects;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectTasks;

public sealed class ProjectTaskQueryService(
    IProjectTaskRepository tasks,
    IProjectRepository projects)
{
    /// <summary>
    /// Lists the tasks of every stage of the project. Returns null if the project does not exist
    /// or belongs to another user, so the caller can answer 404 instead of an empty list.
    /// </summary>
    public async Task<IReadOnlyList<ProjectTaskSummaryDto>?> ListByProjectAsync(
        Guid userId, Guid projectId, ProjectStatus? status, CancellationToken ct)
    {
        var project = await projects.GetByIdAsync(userId, projectId, ct);
        if (project is null)
        {
            return null;
        }

        var projectTasks = await tasks.ListByProjectAsync(userId, projectId, status, ct);
        var stages = project.Stages.ToDictionary(s => s.Id);

        return Sort(projectTasks)
            .Select(t => t.ToSummaryDto(stages[t.StageId]))
            .ToList();
    }

    /// <summary>
    /// Lists the tasks of one of the project's named stages. Returns null if the project is not the
    /// user's or the stage is not one of its named stages (the generic stage is never exposed).
    /// </summary>
    public async Task<IReadOnlyList<ProjectTaskSummaryDto>?> ListByStageAsync(
        Guid userId, Guid projectId, Guid stageId, ProjectStatus? status, CancellationToken ct)
    {
        var project = await projects.GetByIdAsync(userId, projectId, ct);
        var stage = project?.Stages.FirstOrDefault(s => s.Id == stageId && !s.IsGeneric);
        if (stage is null)
        {
            return null;
        }

        var stageTasks = await tasks.ListByStageAsync(userId, stageId, status, ct);

        return Sort(stageTasks)
            .Select(t => t.ToSummaryDto(stage))
            .ToList();
    }

    /// <summary>Returns the task detail, or null if it is not in that project of the user.</summary>
    public async Task<ProjectTaskDto?> GetByIdAsync(
        Guid userId, Guid projectId, Guid taskId, CancellationToken ct)
    {
        var project = await projects.GetByIdAsync(userId, projectId, ct);
        if (project is null)
        {
            return null;
        }

        var task = await tasks.GetByIdAsync(userId, taskId, ct);
        var stage = task is null ? null : project.Stages.FirstOrDefault(s => s.Id == task.StageId);

        return stage is null ? null : task!.ToDto(project.Id, stage);
    }

    // Tasks with a due date come first, the closest one first; the rest follow by creation date.
    private static IEnumerable<ProjectTask> Sort(IEnumerable<ProjectTask> list) => list
        .OrderBy(t => t.DueDate is null)
        .ThenBy(t => t.DueDate)
        .ThenBy(t => t.CreatedAt);
}
