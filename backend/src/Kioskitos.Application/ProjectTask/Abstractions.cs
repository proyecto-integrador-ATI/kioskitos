using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectTasks;

public interface IProjectTaskRepository
{
    /// <summary>Adds a new task. It is persisted by the next SaveChanges of the unit of work.</summary>
    Task AddAsync(ProjectTask task, CancellationToken ct);

    /// <summary>Saves every pending change of the unit of work (the task and its new tags).</summary>
    Task SaveChangesAsync(CancellationToken ct);

    /// <summary>
    /// Like <see cref="SaveChangesAsync"/>, but returns false (and discards the pending changes)
    /// when a tag already exists because another request just saved it.
    /// </summary>
    Task<bool> TrySaveChangesAsync(CancellationToken ct);
}