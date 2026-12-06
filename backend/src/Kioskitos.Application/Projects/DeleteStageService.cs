namespace Kioskitos.Application.Projects;

public enum DeleteStageError
{
    ProjectNotFound,
    StageNotFound,
    GenericStage
}

public sealed record DeleteStageResult(DeleteStageError? Error)
{
    public bool Succeeded => Error is null;

    public static DeleteStageResult Success() => new((DeleteStageError?)null);
    public static DeleteStageResult Failure(DeleteStageError error) => new(error);
}

public sealed class DeleteStageService(IProjectRepository projects)
{
    /// <summary>
    /// Deletes a named stage together with its tasks and renumbers the remaining stages.
    /// A project of another user is reported as not found, so its existence is not revealed.
    /// </summary>
    public async Task<DeleteStageResult> DeleteAsync(Guid userId, Guid projectId, Guid stageId, CancellationToken ct)
    {
        var project = await projects.GetForUpdateAsync(userId, projectId, ct);
        if (project is null)
        {
            return DeleteStageResult.Failure(DeleteStageError.ProjectNotFound);
        }

        var stage = project.Stages.FirstOrDefault(s => s.Id == stageId);
        if (stage is null)
        {
            return DeleteStageResult.Failure(DeleteStageError.StageNotFound);
        }

        // Checked here instead of letting the domain throw, because it is an expected user error.
        // The generic stage id is never exposed, but the API is public.
        if (stage.IsGeneric)
        {
            return DeleteStageResult.Failure(DeleteStageError.GenericStage);
        }

        project.RemoveStage(stage.Id);

        // A single SaveChanges runs in one transaction: EF deletes the orphaned stage and updates
        // the renumbered positions, and the database cascades the delete to the stage's tasks
        // (and their tags), so a failure leaves nothing half deleted.
        await projects.SaveChangesAsync(ct);

        return DeleteStageResult.Success();
    }
}
