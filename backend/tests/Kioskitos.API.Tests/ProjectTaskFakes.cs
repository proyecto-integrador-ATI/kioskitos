using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

/// <summary>
/// In-memory task store. Added tasks are only visible after SaveChanges, like EF. Ownership is
/// resolved through the projects of <paramref name="projects"/>, as the SQL joins do.
/// </summary>
internal sealed class InMemoryProjectTaskRepository(InMemoryProjectRepository? projects = null)
    : IProjectTaskRepository
{
    private readonly List<ProjectTask> _pending = [];
    private readonly List<ProjectTask> _removed = [];

    public List<ProjectTask> Saved { get; } = [];
    public int SaveChangesCalls { get; private set; }

    /// <summary>When true, the next TrySaveChangesAsync fails as if another request had just saved the same tag or removed the same row.</summary>
    public bool FailNextSaveWithNameConflict { get; set; }

    public Task AddAsync(ProjectTask task, CancellationToken ct)
    {
        _pending.Add(task);
        return Task.CompletedTask;
    }

    public Task<ProjectTask?> GetByIdAsync(Guid userId, Guid taskId, CancellationToken ct) =>
        Task.FromResult(OwnedBy(userId).FirstOrDefault(t => t.Id == taskId));

    // Saved tasks are the same instances, so changes to them are "tracked" already.
    public Task<ProjectTask?> FindForUpdateAsync(Guid userId, Guid taskId, CancellationToken ct) =>
        GetByIdAsync(userId, taskId, ct);

    public Task<IReadOnlyList<ProjectTask>> ListByProjectAsync(
        Guid userId, Guid projectId, ProjectStatus? status, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<ProjectTask>>(OwnedBy(userId)
            .Where(t => ProjectOf(t)!.Id == projectId && (status is null || t.Status == status))
            .ToList());

    public Task<IReadOnlyList<ProjectTask>> ListByStageAsync(
        Guid userId, Guid stageId, ProjectStatus? status, CancellationToken ct) =>
        Task.FromResult<IReadOnlyList<ProjectTask>>(OwnedBy(userId)
            .Where(t => t.StageId == stageId && (status is null || t.Status == status))
            .ToList());

    public void Remove(ProjectTask task) => _removed.Add(task);

    private IEnumerable<ProjectTask> OwnedBy(Guid userId) =>
        Saved.Where(t => ProjectOf(t)?.UserId == userId);

    private Project? ProjectOf(ProjectTask task) =>
        projects?.Saved.FirstOrDefault(p => p.Stages.Any(s => s.Id == task.StageId));

    public Task SaveChangesAsync(CancellationToken ct)
    {
        SaveChangesCalls++;
        Saved.AddRange(_pending);
        _pending.Clear();
        Saved.RemoveAll(_removed.Contains);
        _removed.Clear();
        return Task.CompletedTask;
    }

    public async Task<bool> TrySaveChangesAsync(CancellationToken ct)
    {
        if (FailNextSaveWithNameConflict)
        {
            FailNextSaveWithNameConflict = false;
            SaveChangesCalls++;
            _pending.Clear();
            return false;
        }

        await SaveChangesAsync(ct);
        return true;
    }
}
/// <summary>
/// Returns the rows it was given, filtered roughly like the SQL reader does, and in reverse order so
/// tests catch a service that forgets to sort. Records the filter it received. Rows with a planned
/// slot stand for blocks and rows without one for tasks; whether a task has blocks after Since is
/// only checked against the real database (TasksDatabaseTests).
/// </summary>
internal sealed class InMemoryUserTaskReader : IUserTaskReader
{
    public List<(Guid UserId, UserTaskDto Task, ProjectStatus ProjectStatus)> Rows { get; } = [];
    public UserTaskFilter? LastFilter { get; private set; }

    public Task<IReadOnlyList<UserTaskDto>> ListAsync(Guid userId, UserTaskFilter filter, CancellationToken ct)
    {
        LastFilter = filter;
        var closed = new[] { ProjectStatus.Finished, ProjectStatus.Discarded };

        var found = Rows
            .Where(r => r.UserId == userId)
            .Where(r => filter.Kind == UserTaskListKind.Planned
                ? r.Task.PlannedStart < filter.To && r.Task.PlannedEnd > filter.From
                : r.Task.PlannedStart is null && !closed.Contains(r.Task.Status) && !closed.Contains(r.ProjectStatus))
            .Select(r => r.Task)
            .Reverse()
            .ToList();

        return Task.FromResult<IReadOnlyList<UserTaskDto>>(found);
    }
}
