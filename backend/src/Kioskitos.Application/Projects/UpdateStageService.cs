using Kioskitos.Application.StageNames;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Projects;

/// <summary>New type and details of a stage. A new stage name is created for the user on the fly.</summary>
public sealed record UpdateStageCommand(Guid ProjectId, Guid StageId, StageInput Stage);

public enum UpdateStageError
{
    InvalidData,
    ProjectNotFound,
    StageNotFound,
    GenericStage,
    StageAlreadyExists
}

public sealed record UpdateStageResult(StageDto? Stage, UpdateStageError? Error)
{
    public bool Succeeded => Error is null;

    public static UpdateStageResult Success(StageDto stage) => new(stage, null);
    public static UpdateStageResult Failure(UpdateStageError error) => new(null, error);
}

public sealed class UpdateStageService(IProjectRepository projects, IStageNameRepository stageNames)
{
    /// <summary>
    /// Replaces the type and details of a named stage. Its position, tasks and time records are
    /// left untouched. A project of another user is reported as not found.
    /// </summary>
    public async Task<UpdateStageResult> UpdateAsync(Guid userId, UpdateStageCommand command, CancellationToken ct)
    {
        if (!IsValid(command))
        {
            return UpdateStageResult.Failure(UpdateStageError.InvalidData);
        }

        var attempt = await TryUpdateAsync(userId, command, ct);
        if (attempt.Stage is null)
        {
            return UpdateStageResult.Failure(attempt.Error!.Value);
        }

        // Same race as in AddStageService: another request of the user may have just saved the
        // same new stage name. The failed save discards the tracked changes, so we start over
        // and this time the name is found and reused (or it is now used by another stage).
        if (!await projects.TrySaveChangesAsync(ct))
        {
            attempt = await TryUpdateAsync(userId, command, ct);
            if (attempt.Stage is null)
            {
                return UpdateStageResult.Failure(attempt.Error!.Value);
            }

            await projects.SaveChangesAsync(ct);
        }

        var taskCounts = await projects.CountTasksByStageAsync(command.ProjectId, ct);
        return UpdateStageResult.Success(attempt.Stage.ToDto(taskCounts.GetValueOrDefault(attempt.Stage.Id)));
    }

    /// <summary>Loads the project and applies the changes to the unit of work, without saving.</summary>
    private async Task<(Stage? Stage, UpdateStageError? Error)> TryUpdateAsync(
        Guid userId, UpdateStageCommand command, CancellationToken ct)
    {
        var project = await projects.GetForUpdateAsync(userId, command.ProjectId, ct);
        if (project is null)
        {
            return (null, UpdateStageError.ProjectNotFound);
        }

        var stage = project.Stages.FirstOrDefault(s => s.Id == command.StageId);
        if (stage is null)
        {
            return (null, UpdateStageError.StageNotFound);
        }

        // The rest are checked here instead of letting the domain throw, because they are
        // expected user errors. The generic stage id is never exposed, but the API is public.
        if (stage.IsGeneric)
        {
            return (null, UpdateStageError.GenericStage);
        }

        var stageName = await StageTypeResolution.FindOrCreateAsync(stageNames, userId, command.Stage.StageName, ct);
        if (project.Stages.Any(s => s.Id != stage.Id && s.StageNameId == stageName.Id))
        {
            return (null, UpdateStageError.StageAlreadyExists);
        }

        return (project.UpdateStage(stage.Id, stageName, command.Stage.ToDetails()), null);
    }

    private static bool IsValid(UpdateStageCommand command) =>
        command.ProjectId != Guid.Empty && command.StageId != Guid.Empty && command.Stage.IsValid();
}
