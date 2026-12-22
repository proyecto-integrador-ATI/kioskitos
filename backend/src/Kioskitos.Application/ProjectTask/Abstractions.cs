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
    /// when another request just saved the same tag, or removed the task or one of its blocks.
    /// </summary>
    Task<bool> TrySaveChangesAsync(CancellationToken ct);
}
/// <summary>The lists of tasks the planning screen asks for.</summary>
public enum UserTaskListKind
{
    /// <summary>One row per planned block in a window of the calendar.</summary>
    Planned,

    /// <summary>Pending tasks with nothing planned from a moment on ("Tareas por planificar").</summary>
    Unplanned,

    /// <summary>Every pending task, planned or not, to pick one to plan.</summary>
    Pending
}

/// <summary>
/// Which of the user's tasks to read across all their projects. A task is pending while neither
/// it nor its project is finished or discarded.
/// </summary>
public sealed record UserTaskFilter
{
    private UserTaskFilter(UserTaskListKind kind, DateTime? from = null, DateTime? to = null, DateTime? since = null)
    {
        Kind = kind;
        From = from;
        To = to;
        Since = since;
    }

    public UserTaskListKind Kind { get; }

    /// <summary>UTC start of the window; only for <see cref="UserTaskListKind.Planned"/>.</summary>
    public DateTime? From { get; }

    /// <summary>UTC end (exclusive) of the window; only for <see cref="UserTaskListKind.Planned"/>.</summary>
    public DateTime? To { get; }

    /// <summary>UTC moment blocks must end after to count; only for <see cref="UserTaskListKind.Unplanned"/>.</summary>
    public DateTime? Since { get; }

    /// <summary>Planned blocks that overlap [from, to), whatever the status of their task.</summary>
    public static UserTaskFilter PlannedBetween(DateTime from, DateTime to) =>
        new(UserTaskListKind.Planned, from: from, to: to);

    /// <summary>
    /// Pending tasks with no block ending after <paramref name="since"/>: never planned, or planned
    /// only before it. With the start of the user's day, a task worked on yesterday but not
    /// finished comes back to be planned again.
    /// </summary>
    public static UserTaskFilter UnplannedSince(DateTime since) =>
        new(UserTaskListKind.Unplanned, since: since);

    /// <summary>Every pending task, whatever its blocks.</summary>
    public static UserTaskFilter Pending { get; } = new(UserTaskListKind.Pending);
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
