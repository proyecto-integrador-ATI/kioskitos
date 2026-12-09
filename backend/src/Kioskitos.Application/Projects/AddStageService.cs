using Kioskitos.Application.StageNames;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Projects;

/// <summary>Stage to add at the end of a project. A new stage name is created for the user on the fly.</summary>
public sealed record AddStageCommand(Guid ProjectId, StageInput Stage);

public enum AddStageError
{
    InvalidData,
    ProjectNotFound,
    ProjectWithoutStages,
    StageAlreadyExists
}

public sealed record AddStageResult(StageDto? Stage, AddStageError? Error)
{
    public bool Succeeded => Error is null;

    public static AddStageResult Success(StageDto stage) => new(stage, null);
    public static AddStageResult Failure(AddStageError error) => new(null, error);
}

public sealed class AddStageService(IProjectRepository projects, IStageNameRepository stageNames)
{
    public async Task<AddStageResult> AddAsync(Guid userId, AddStageCommand command, CancellationToken ct)
    {
        if (!IsValid(command))
        {
            return AddStageResult.Failure(AddStageError.InvalidData);
        }

        var attempt = await TryAddAsync(userId, command, ct);
        if (attempt.Stage is null)
        {
            return AddStageResult.Failure(attempt.Error!.Value);
        }

        // Single save: the stage and a new stage name are stored together or not at all.
        // If another request of the same user saved that stage name in the meantime, the save fails
        // and the tracked changes are discarded. Then we start over: this time the name exists and
        // is reused, or the other request already added it to this project and we report it.
        if (!await projects.TrySaveChangesAsync(ct))
        {
            attempt = await TryAddAsync(userId, command, ct);
            if (attempt.Stage is null)
            {
                return AddStageResult.Failure(attempt.Error!.Value);
            }

            await projects.SaveChangesAsync(ct);
        }

        return AddStageResult.Success(attempt.Stage.ToDto(taskCount: 0));
    }

    /// <summary>Loads the project and adds the stage to the unit of work, without saving.</summary>
    private async Task<(Stage? Stage, AddStageError? Error)> TryAddAsync(
        Guid userId, AddStageCommand command, CancellationToken ct)
    {
        // A project of another user is reported as not found, so its existence is not revealed.
        var project = await projects.GetForUpdateAsync(userId, command.ProjectId, ct);
        if (project is null)
        {
            return (null, AddStageError.ProjectNotFound);
        }

        // Checked here instead of letting the domain throw, because both are expected user errors.
        if (!project.HasStages)
        {
            return (null, AddStageError.ProjectWithoutStages);
        }

        var name = command.Stage.StageName.Trim();
        var existing = await stageNames.FindByNamesAsync(userId, [name], ct);
        var stageName = existing.FirstOrDefault(sn =>
            string.Equals(sn.Name, name, StringComparison.OrdinalIgnoreCase));

        if (stageName is null)
        {
            stageName = new StageName(userId, name);
            await stageNames.AddAsync(stageName, ct);
        }
        else if (project.Stages.Any(s => s.StageNameId == stageName.Id))
        {
            return (null, AddStageError.StageAlreadyExists);
        }

        return (project.AddStage(stageName, command.Stage.ToDetails()), null);
    }

    private static bool IsValid(AddStageCommand command) =>
        command.ProjectId != Guid.Empty && command.Stage.IsValid();
}
