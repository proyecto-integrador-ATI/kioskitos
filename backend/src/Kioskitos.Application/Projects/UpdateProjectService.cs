using Kioskitos.Application.Common;
using Kioskitos.Application.Tags;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Projects;

/// <param name="Version">The <see cref="Project.Version"/> the client read before editing.</param>
public sealed record UpdateProjectCommand(
    Guid ClientId,
    string Name,
    string? Description,
    string? Objectives,
    string? Scope,
    ProjectStatus Status,
    DateOnly? DueDate,
    IReadOnlyList<string> TagNames,
    int Version);

public enum UpdateProjectError
{
    InvalidData,
    NotFound,
    ClientNotFound,
    ProjectChanged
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
    /// them are left untouched. A project or client of another user is reported as not found,
    /// and a project saved by someone else since the client read it is reported as changed.
    /// </summary>
    public async Task<UpdateProjectResult> UpdateAsync(
        Guid userId, Guid projectId, UpdateProjectCommand command, CancellationToken ct)
    {
        if (!IsValid(command))
        {
            return UpdateProjectResult.Failure(UpdateProjectError.InvalidData);
        }

        var project = await projects.GetForUpdateAsync(userId, projectId, ct);
        var error = CheckLoaded(project, command);
        if (error is not null)
        {
            return UpdateProjectResult.Failure(error.Value);
        }

        // Only checked when it changes; the current client is already known to be the user's.
        if (project!.ClientId != command.ClientId
            && !await clientOwnership.IsOwnedByAsync(command.ClientId, userId, ct))
        {
            return UpdateProjectResult.Failure(UpdateProjectError.ClientNotFound);
        }

        await ApplyAsync(project, userId, command, ct);

        // The save fails if another request saved one of our new tags (same race as in
        // CreateProjectService) or saved the project after we loaded it. The failed save clears
        // the unit of work, so the project is loaded again: a reused tag is found this time, and
        // a newer save shows up as a changed version.
        if (!await projects.TrySaveChangesAsync(ct))
        {
            project = await projects.GetForUpdateAsync(userId, projectId, ct);
            error = CheckLoaded(project, command);
            if (error is not null)
            {
                return UpdateProjectResult.Failure(error.Value);
            }

            await ApplyAsync(project!, userId, command, ct);
            await projects.SaveChangesAsync(ct);
        }

        // Stages are not touched here, but the response is the full detail, counts included.
        var taskCounts = await projects.CountTasksByStageAsync(project!.Id, ct);
        return UpdateProjectResult.Success(project.ToDto(taskCounts));
    }

    /// <summary>
    /// Changes only the status of a project, so edits saved elsewhere since the client loaded
    /// the project are kept. A project of another user is reported as not found.
    /// </summary>
    public async Task<UpdateProjectResult> ChangeStatusAsync(
        Guid userId, Guid projectId, ProjectStatus status, CancellationToken ct)
    {
        if (!Enum.IsDefined(status))
        {
            return UpdateProjectResult.Failure(UpdateProjectError.InvalidData);
        }

        var project = await projects.GetForUpdateAsync(userId, projectId, ct);
        if (project is null)
        {
            return UpdateProjectResult.Failure(UpdateProjectError.NotFound);
        }

        project.ChangeStatus(status);

        // Another save between our load and write bumps Version, so this one fails. Only the
        // status is being changed, so applying it again on the fresh project is safe.
        if (!await projects.TrySaveChangesAsync(ct))
        {
            project = await projects.GetForUpdateAsync(userId, projectId, ct);
            if (project is null)
            {
                return UpdateProjectResult.Failure(UpdateProjectError.NotFound);
            }

            project.ChangeStatus(status);
            await projects.SaveChangesAsync(ct);
        }

        var taskCounts = await projects.CountTasksByStageAsync(project.Id, ct);
        return UpdateProjectResult.Success(project.ToDto(taskCounts));
    }

    private static UpdateProjectError? CheckLoaded(Project? project, UpdateProjectCommand command) =>
        project is null ? UpdateProjectError.NotFound
        : project.Version != command.Version ? UpdateProjectError.ProjectChanged
        : null;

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
