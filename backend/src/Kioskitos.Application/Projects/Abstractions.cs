using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Projects;

public interface IProjectRepository
{
    Task AddAsync(Project project, CancellationToken ct);

    /// <summary>Returns the project with its tags, only if it belongs to the user.</summary>
    Task<Project?> GetByIdAsync(Guid userId, Guid projectId, CancellationToken ct);

    /// <summary>
    /// Like <see cref="GetByIdAsync"/>, but the project, its tags and its stages are tracked so the
    /// changes made to them are persisted by the next SaveChanges. Use it only to modify the project.
    /// </summary>
    Task<Project?> GetForUpdateAsync(Guid userId, Guid projectId, CancellationToken ct);

    /// <summary>Returns the user's projects for a client, with their tags.</summary>
    Task<IReadOnlyList<Project>> ListByClientAsync(Guid userId, Guid clientId, CancellationToken ct);

    /// <summary>Returns every project of the user across all clients, with their tags and client name.</summary>
    Task<IReadOnlyList<ProjectWithClientName>> ListByUserAsync(Guid userId, CancellationToken ct);

    /// <summary>
    /// Number of tasks of each stage of the project, by stage id. Stages without tasks are left out.
    /// The caller must have checked that the project belongs to the user.
    /// </summary>
    Task<IReadOnlyDictionary<Guid, int>> CountTasksByStageAsync(Guid projectId, CancellationToken ct);

    /// <summary>Saves every pending change of the unit of work (projects, stages and new tags).</summary>
    Task SaveChangesAsync(CancellationToken ct);

    /// <summary>
    /// Like <see cref="SaveChangesAsync"/>, but returns false (and discards the pending changes)
    /// when another request saved first: a tag or stage name that already exists, a stage type
    /// already used in the project, or a project whose stages changed since it was loaded.
    /// </summary>
    Task<bool> TrySaveChangesAsync(CancellationToken ct);
}

/// <summary>
/// Read model for the cross-client list. Project has no Client navigation, so the
/// repository joins the client and hands its name alongside the entity.
/// </summary>
public sealed record ProjectWithClientName(Project Project, string ClientName);

public interface IClientOwnershipChecker
{
    /// <summary>True if the client exists and belongs to the user.</summary>
    Task<bool> IsOwnedByAsync(Guid clientId, Guid userId, CancellationToken ct);
}
