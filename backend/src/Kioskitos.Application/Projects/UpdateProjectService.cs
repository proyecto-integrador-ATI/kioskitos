using Kioskitos.Application.Common;
using Kioskitos.Application.Tags;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Projects;

public sealed record UpdateProjectCommand(
    Guid ClientId,
    string Name,
    string? Description,
    string? Objectives,
    string? Scope,
    ProjectStatus Status,
    DateOnly? DueDate,
    IReadOnlyList<string> TagNames);

public enum UpdateProjectError
{
    InvalidData,
    NotFound,
    ClientNotFound
}

public sealed record UpdateProjectResult(ProjectDto? Project, UpdateProjectError? Error)
{
    public bool Succeeded => Error is null;

    public static UpdateProjectResult Success(ProjectDto project) => new(project, null);
    public static UpdateProjectResult Failure(UpdateProjectError error) => new(null, error);
}

public sealed class UpdateProjectService(
    IProjectRepository projects,
    ITagRepository tags,
    IClientOwnershipChecker clientOwnership)
{
    /// <summary>
    /// Replaces the general data and tags of a project. Stages and everything hanging from
    /// them are left untouched. A project or client of another user is reported as not found.
    /// </summary>
    public async Task<UpdateProjectResult> UpdateAsync(
        Guid userId, Guid projectId, UpdateProjectCommand command, CancellationToken ct)
    {
        if (!IsValid(command))
        {
            return UpdateProjectResult.Failure(UpdateProjectError.InvalidData);
        }

        var project = await projects.GetForUpdateAsync(userId, projectId, ct);
        if (project is null)
        {
            return UpdateProjectResult.Failure(UpdateProjectError.NotFound);
        }

        // Only checked when it changes; the current client is already known to be the user's.
        if (project.ClientId != command.ClientId
            && !await clientOwnership.IsOwnedByAsync(command.ClientId, userId, ct))
        {
            return UpdateProjectResult.Failure(UpdateProjectError.ClientNotFound);
        }

        await ApplyAsync(project, userId, command, ct);

        // Same race as in CreateProjectService: another request may have just saved one of our
        // new tags. The failed save clears the unit of work, so the project is loaded again and
        // this time the tag is found and reused.
        if (!await projects.TrySaveChangesAsync(ct))
        {
            project = await projects.GetForUpdateAsync(userId, projectId, ct);
            if (project is null)
            {
                return UpdateProjectResult.Failure(UpdateProjectError.NotFound);
            }

            await ApplyAsync(project, userId, command, ct);
            await projects.SaveChangesAsync(ct);
        }

        // Stages are not touched here, but the response is the full detail, counts included.
        var taskCounts = await projects.CountTasksByStageAsync(project.Id, ct);
        return UpdateProjectResult.Success(project.ToDto(taskCounts));
    }

    private async Task ApplyAsync(Project project, Guid userId, UpdateProjectCommand command, CancellationToken ct)
    {
        var projectTags = await NameResolution.ResolveAsync(
            NameResolution.Clean(command.TagNames),
            names => tags.FindByNamesAsync(userId, names, ct),
            name => new Tag(userId, name),
            tag => tags.AddAsync(tag, ct),
            tag => tag.Name);

        project.UpdateDetails(
            command.ClientId,
            command.Name,
            command.Description,
            command.Objectives,
            command.Scope,
            command.Status,
            command.DueDate);
        project.ReplaceTags(projectTags);
    }

    private static bool IsValid(UpdateProjectCommand command) =>
        command.ClientId != Guid.Empty
        && !string.IsNullOrWhiteSpace(command.Name)
        && command.Name.Trim().Length <= Project.NameMaxLength
        && FitsText(command.Description)
        && FitsText(command.Objectives)
        && FitsText(command.Scope)
        && Enum.IsDefined(command.Status)
        && NameResolution.AreValid(command.TagNames, Tag.NameMaxLength);

    private static bool FitsText(string? value) =>
        value is null || value.Trim().Length <= Project.TextMaxLength;
}