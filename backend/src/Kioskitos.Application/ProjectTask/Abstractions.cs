using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectTasks;

public interface IProjectTaskRepository
{
    /// <summary>Adds a new task. It is persisted by the next SaveChanges of the unit of work.</summary>
    Task AddAsync(ProjectTask task, CancellationToken ct);

    /// <summary>Returns the task with its tags, only if its project belongs to the user.</summary>
    Task<ProjectTask?> GetByIdAsync(Guid userId, Guid taskId, CancellationToken ct);

    /// <summary>
    /// Like <see cref="GetByIdAsync"/>, but tracked, so the changes made to the task and its tags
    /// are saved by the next SaveChanges.
    /// </summary>
    Task<ProjectTask?> FindForUpdateAsync(Guid userId, Guid taskId, CancellationToken ct);

    /// <summary>Returns the tasks of every stage of the user's project, with their tags, optionally only those in a status.</summary>
    Task<IReadOnlyList<ProjectTask>> ListByProjectAsync(
        Guid userId, Guid projectId, ProjectStatus? status, CancellationToken ct);

    /// <summary>Returns the tasks of a stage of the user's projects, with their tags, optionally only those in a status.</summary>
    Task<IReadOnlyList<ProjectTask>> ListByStageAsync(
        Guid userId, Guid stageId, ProjectStatus? status, CancellationToken ct);

    /// <summary>Marks a tracked task for deletion. Its tag links go with it on the next SaveChanges.</summary>
    void Remove(ProjectTask task);

    /// <summary>Saves every pending change of the unit of work (the task and its new tags).</summary>
    Task SaveChangesAsync(CancellationToken ct);

    /// <summary>
    /// Like <see cref="SaveChangesAsync"/>, but returns false (and discards the pending changes)
    /// when a tag already exists because another request just saved it.
    /// </summary>
    Task<bool> TrySaveChangesAsync(CancellationToken ct);
}
/// <summary>Which of the user's tasks to read across all their projects.</summary>
public sealed record UserTaskFilter
{
    private UserTaskFilter(DateTime? from, DateTime? to)
    {
        From = from;
        To = to;
    }

    /// <summary>UTC start of the window, for planned tasks; null for the unplanned list.</summary>
    public DateTime? From { get; }

    /// <summary>UTC end (exclusive) of the window, for planned tasks; null for the unplanned list.</summary>
    public DateTime? To { get; }

    public bool UnplannedOnly => From is null;

    /// <summary>Planned tasks whose slot overlaps [from, to), whatever their status.</summary>
    public static UserTaskFilter PlannedBetween(DateTime from, DateTime to) => new(from, to);

    /// <summary>
    /// Tasks without a slot that are still pending: neither the task nor its project is
    /// finished or discarded.
    /// </summary>
    public static UserTaskFilter Unplanned { get; } = new(null, null);
}

/// <summary>Read side of the tasks across every project of a user (planning calendar, upcoming tasks).</summary>
public interface IUserTaskReader
{
    /// <summary>
    /// Returns the user's tasks that match the filter, with their project, client and stage names.
    /// Unsorted: the caller decides the order.
    /// </summary>
    Task<IReadOnlyList<UserTaskDto>> ListAsync(Guid userId, UserTaskFilter filter, CancellationToken ct);
}
