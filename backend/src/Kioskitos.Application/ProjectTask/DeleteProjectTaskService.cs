using Kioskitos.Application.Projects;

namespace Kioskitos.Application.ProjectTasks;

public enum DeleteProjectTaskError
{
    TaskNotFound
}

public sealed record DeleteProjectTaskResult(DeleteProjectTaskError? Error)
{
    public bool Succeeded => Error is null;

    public static DeleteProjectTaskResult Success() => new((DeleteProjectTaskError?)null);
    public static DeleteProjectTaskResult Failure(DeleteProjectTaskError error) => new(error);
}

public sealed class DeleteProjectTaskService(
    IProjectTaskRepository tasks,
    IProjectRepository projects)
{
    /// <summary>
    /// Deletes the task and its tag links (the tags themselves stay). A task of another user,
    /// or of another project, is reported as TaskNotFound so its existence is not revealed.
    /// </summary>
    public async Task<DeleteProjectTaskResult> DeleteAsync(
        Guid userId, Guid projectId, Guid taskId, CancellationToken ct)
    {
        var project = await projects.GetByIdAsync(userId, projectId, ct);
        if (project is null)
        {
            return DeleteProjectTaskResult.Failure(DeleteProjectTaskError.TaskNotFound);
        }

        var task = await tasks.FindForUpdateAsync(userId, taskId, ct);
        if (task is null || project.Stages.All(s => s.Id != task.StageId))
        {
            return DeleteProjectTaskResult.Failure(DeleteProjectTaskError.TaskNotFound);
        }

        // A single SaveChanges runs in one transaction: the task and its tag links go together.
        tasks.Remove(task);
        await tasks.SaveChangesAsync(ct);

        return DeleteProjectTaskResult.Success();
    }
}
