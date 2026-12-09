using Kioskitos.Application.Common;
using Kioskitos.Application.StageNames;
using Kioskitos.Application.Tags;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Projects;

public sealed record CreateProjectCommand(
    Guid ClientId,
    string Name,
    string? Description,
    string? Objectives,
    string? Scope,
    bool HasStages,
    DateOnly? DueDate,
    ProjectStatus? Status,
    IReadOnlyList<string> TagNames,
    // In order. Required (at least one) when HasStages is true; each type can appear only once.
    IReadOnlyList<StageInput> Stages);

public enum CreateProjectError
{
    InvalidData,
    ClientNotFound
}

public sealed record CreateProjectResult(ProjectDto? Project, CreateProjectError? Error)
{
    public bool Succeeded => Error is null;

    public static CreateProjectResult Success(ProjectDto project) => new(project, null);
    public static CreateProjectResult Failure(CreateProjectError error) => new(null, error);
}

public sealed class CreateProjectService(
    IProjectRepository projects,
    ITagRepository tags,
    IStageNameRepository stageNames,
    IClientOwnershipChecker clientOwnership)
{
    public async Task<CreateProjectResult> CreateAsync(
        Guid userId, CreateProjectCommand command, CancellationToken ct)
    {
        if (!IsValid(command))
        {
            return CreateProjectResult.Failure(CreateProjectError.InvalidData);
        }

        // A client of another user is reported as not found, so its existence is not revealed.
        if (!await clientOwnership.IsOwnedByAsync(command.ClientId, userId, ct))
        {
            return CreateProjectResult.Failure(CreateProjectError.ClientNotFound);
        }

        var project = await BuildProjectAsync(userId, command, ct);

        // Single save: the project, its stages and any new tag or stage name are stored together or not at all.
        // If another request of the same user saved one of our new tags or stage names in the meantime,
        // the save fails. Then we build the project again: this time that name exists and is reused.
        if (!await projects.TrySaveChangesAsync(ct))
        {
            project = await BuildProjectAsync(userId, command, ct);
            await projects.SaveChangesAsync(ct);
        }

        // A new project has no tasks yet.
        return CreateProjectResult.Success(project.ToDto(new Dictionary<Guid, int>()));
    }

    /// <summary>Creates the project with its tags and stages and adds everything to the unit of work, without saving.</summary>
    private async Task<Project> BuildProjectAsync(Guid userId, CreateProjectCommand command, CancellationToken ct)
    {
        var project = new Project(
            userId,
            command.ClientId,
            command.Name,
            command.Description,
            command.Objectives,
            command.Scope,
            command.HasStages,
            command.DueDate,
            command.Status ?? ProjectStatus.Planning);

        var projectTags = await NameResolution.ResolveAsync(
            NameResolution.Clean(command.TagNames),
            names => tags.FindByNamesAsync(userId, names, ct),
            name => new Tag(userId, name),
            tag => tags.AddAsync(tag, ct),
            tag => tag.Name);

        foreach (var tag in projectTags)
        {
            project.AddTag(tag);
        }

        // Stages keep the order in which they were sent. Validation already rejected repeated
        // types, so each stage gets the stage name resolved at its same position.
        var projectStageNames = await NameResolution.ResolveAsync(
            StageTypeNames(command),
            names => stageNames.FindByNamesAsync(userId, names, ct),
            name => new StageName(userId, name),
            stageName => stageNames.AddAsync(stageName, ct),
            stageName => stageName.Name);

        foreach (var (stage, stageName) in command.Stages.Zip(projectStageNames))
        {
            project.AddStage(stageName, stage.ToDetails());
        }

        await projects.AddAsync(project, ct);

        return project;
    }

    private static bool IsValid(CreateProjectCommand command) =>
        command.ClientId != Guid.Empty
        && !string.IsNullOrWhiteSpace(command.Name)
        && command.Name.Trim().Length <= Project.NameMaxLength
        && FitsText(command.Description)
        && FitsText(command.Objectives)
        && FitsText(command.Scope)
        && (command.Status is null || Enum.IsDefined(command.Status.Value))
        && NameResolution.AreValid(command.TagNames, Tag.NameMaxLength)
        && AreValidStages(command);

    // With stages: at least one, each valid, without repeating types. Without stages: none (only the generic one).
    private static bool AreValidStages(CreateProjectCommand command) =>
        command.HasStages
            ? command.Stages.Count > 0
              && command.Stages.All(s => s.IsValid())
              && NameResolution.Clean(StageTypeNames(command)).Count == command.Stages.Count
            : command.Stages.Count == 0;

    private static IReadOnlyList<string> StageTypeNames(CreateProjectCommand command) =>
        command.Stages.Select(s => s.StageName.Trim()).ToList();

    private static bool FitsText(string? value) =>
        value is null || value.Trim().Length <= Project.TextMaxLength;
}
