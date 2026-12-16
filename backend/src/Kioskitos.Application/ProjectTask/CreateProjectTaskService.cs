using Kioskitos.Application.Common;
using Kioskitos.Application.Projects;
using Kioskitos.Application.Tags;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectTasks;

public sealed record CreateProjectTaskCommand(
    Guid ProjectId,
    Guid? StageId,
    string Name,
    string? Description,
    ProjectStatus? Status,
    TaskPriority? Priority,
    decimal? EstimatedHours,
    DateOnly? DueDate,
    bool HasDeliverable,
    string? Comments,
    IReadOnlyList<string> TagNames);

public enum CreateProjectTaskError
{
    InvalidData,
    ProjectNotFound,
    InvalidStage
}

public sealed record CreateProjectTaskResult(ProjectTaskDto? Task, CreateProjectTaskError? Error)
{
    public bool Succeeded => Error is null;

    public static CreateProjectTaskResult Success(ProjectTaskDto task) => new(task, null);
    public static CreateProjectTaskResult Failure(CreateProjectTaskError error) => new(null, error);
}

public sealed class CreateProjectTaskService(
    IProjectTaskRepository tasks,
    IProjectRepository projects,
    ITagRepository tags)
{
    public async Task<CreateProjectTaskResult> CreateAsync(
        Guid userId, CreateProjectTaskCommand command, CancellationToken ct)
    {
        if (!IsValid(command))
        {
            return CreateProjectTaskResult.Failure(CreateProjectTaskError.InvalidData);
        }

        // Only returns the user's projects: one of another user is reported as not found.
        var project = await projects.GetByIdAsync(userId, command.ProjectId, ct);
        if (project is null)
        {
            return CreateProjectTaskResult.Failure(CreateProjectTaskError.ProjectNotFound);
        }

        var stage = ProjectTaskRules.FindStage(project, command.StageId);
        if (stage is null)
        {
            return CreateProjectTaskResult.Failure(CreateProjectTaskError.InvalidStage);
        }

        var task = await BuildTaskAsync(userId, stage.Id, command, ct);

        // Same retry as when creating a project: if another request saved one of our new tags
        // in the meantime, build the task again so that tag is reused.
        if (!await tasks.TrySaveChangesAsync(ct))
        {
            task = await BuildTaskAsync(userId, stage.Id, command, ct);
            await tasks.SaveChangesAsync(ct);
        }

        return CreateProjectTaskResult.Success(task.ToDto(project.Id, stage));
    }

    /// <summary>Creates the task with its tags and adds everything to the unit of work, without saving.</summary>
    private async Task<ProjectTask> BuildTaskAsync(
        Guid userId, Guid stageId, CreateProjectTaskCommand command, CancellationToken ct)
    {
        var task = new ProjectTask(
            stageId,
            command.Name,
            command.Description,
            command.EstimatedHours,
            command.DueDate,
            command.HasDeliverable,
            command.Comments,
            command.Status ?? ProjectStatus.Planning,
            command.Priority ?? TaskPriority.Medium);

        var taskTags = await NameResolution.ResolveAsync(
            NameResolution.Clean(command.TagNames),
            names => tags.FindByNamesAsync(userId, names, ct),
            name => new Tag(userId, name),
            tag => tags.AddAsync(tag, ct),
            tag => tag.Name);

        foreach (var tag in taskTags)
        {
            task.AddTag(tag);
        }

        await tasks.AddAsync(task, ct);

        return task;
    }

    private static bool IsValid(CreateProjectTaskCommand command) =>
        command.ProjectId != Guid.Empty
        && ProjectTaskRules.IsValid(
            command.Name,
            command.Description,
            command.Comments,
            command.EstimatedHours,
            command.Status,
            command.Priority,
            command.TagNames);
}