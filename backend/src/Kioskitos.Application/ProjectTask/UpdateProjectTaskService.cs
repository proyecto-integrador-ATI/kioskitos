using Kioskitos.Application.Common;
using Kioskitos.Application.Projects;
using Kioskitos.Application.Tags;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectTasks;

public sealed record UpdateProjectTaskCommand(
    Guid? StageId,
    string Name,
    string? Description,
    ProjectStatus Status,
    TaskPriority Priority,
    decimal? EstimatedHours,
    DateOnly? DueDate,
    bool HasDeliverable,
    string? Comments,
    IReadOnlyList<string> TagNames);

public enum UpdateProjectTaskError
{
    InvalidData,
    TaskNotFound,
    InvalidStage
}

public sealed record UpdateProjectTaskResult(ProjectTaskDto? Task, UpdateProjectTaskError? Error)
{
    public bool Succeeded => Error is null;

    public static UpdateProjectTaskResult Success(ProjectTaskDto task) => new(task, null);
    public static UpdateProjectTaskResult Failure(UpdateProjectTaskError error) => new(null, error);
}

public sealed class UpdateProjectTaskService(
    IProjectTaskRepository tasks,
    IProjectRepository projects,
    ITagRepository tags)
{
    /// <summary>
    /// Replaces the task data and its tags. The task can only move to another stage of the same
    /// project. A task of another user (or of another project) is reported as TaskNotFound.
    /// </summary>
    public async Task<UpdateProjectTaskResult> UpdateAsync(
        Guid userId, Guid projectId, Guid taskId, UpdateProjectTaskCommand command, CancellationToken ct)
    {
        if (!IsValid(command))
        {
            return UpdateProjectTaskResult.Failure(UpdateProjectTaskError.InvalidData);
        }

        var project = await projects.GetByIdAsync(userId, projectId, ct);
        var task = await FindInProjectAsync(userId, project, taskId, ct);
        if (task is null)
        {
            return UpdateProjectTaskResult.Failure(UpdateProjectTaskError.TaskNotFound);
        }

        var stage = ProjectTaskRules.FindStage(project!, command.StageId);
        if (stage is null)
        {
            return UpdateProjectTaskResult.Failure(UpdateProjectTaskError.InvalidStage);
        }

        await ApplyAsync(userId, task, stage.Id, command, ct);

        // Same retry as when creating: if another request saved one of our new tags in the
        // meantime, the pending changes were discarded, so load the task again and reapply them.
        if (!await tasks.TrySaveChangesAsync(ct))
        {
            task = await tasks.FindForUpdateAsync(userId, taskId, ct);
            if (task is null)
            {
                return UpdateProjectTaskResult.Failure(UpdateProjectTaskError.TaskNotFound);
            }

            await ApplyAsync(userId, task, stage.Id, command, ct);
            await tasks.SaveChangesAsync(ct);
        }

        return UpdateProjectTaskResult.Success(task.ToDto(project!.Id, stage));
    }

    /// <summary>Changes only the status, for the quick selector of the lists.</summary>
    public async Task<UpdateProjectTaskResult> ChangeStatusAsync(
        Guid userId, Guid projectId, Guid taskId, ProjectStatus status, CancellationToken ct)
    {
        if (!Enum.IsDefined(status))
        {
            return UpdateProjectTaskResult.Failure(UpdateProjectTaskError.InvalidData);
        }

        var project = await projects.GetByIdAsync(userId, projectId, ct);
        var task = await FindInProjectAsync(userId, project, taskId, ct);
        if (task is null)
        {
            return UpdateProjectTaskResult.Failure(UpdateProjectTaskError.TaskNotFound);
        }

        task.ChangeStatus(status);
        await tasks.SaveChangesAsync(ct);

        var stage = project!.Stages.First(s => s.Id == task.StageId);
        return UpdateProjectTaskResult.Success(task.ToDto(project.Id, stage));
    }

    // The task must be in one of the stages of that project of the user.
    private async Task<ProjectTask?> FindInProjectAsync(
        Guid userId, Project? project, Guid taskId, CancellationToken ct)
    {
        if (project is null)
        {
            return null;
        }

        var task = await tasks.FindForUpdateAsync(userId, taskId, ct);
        return task is not null && project.Stages.Any(s => s.Id == task.StageId) ? task : null;
    }

    private async Task ApplyAsync(
        Guid userId, ProjectTask task, Guid stageId, UpdateProjectTaskCommand command, CancellationToken ct)
    {
        task.Update(
            stageId,
            command.Name,
            command.Description,
            command.Status,
            command.Priority,
            command.EstimatedHours,
            command.DueDate,
            command.HasDeliverable,
            command.Comments);

        var taskTags = await NameResolution.ResolveAsync(
            NameResolution.Clean(command.TagNames),
            names => tags.FindByNamesAsync(userId, names, ct),
            name => new Tag(userId, name),
            tag => tags.AddAsync(tag, ct),
            tag => tag.Name);

        task.ReplaceTags(taskTags);
    }

    private static bool IsValid(UpdateProjectTaskCommand command) =>
        ProjectTaskRules.IsValid(
            command.Name,
            command.Description,
            command.Comments,
            command.EstimatedHours,
            command.Status,
            command.Priority,
            command.TagNames);
}
