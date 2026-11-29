using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

/// <summary>In-memory task store. Added tasks are only visible after SaveChanges, like EF.</summary>
internal sealed class InMemoryProjectTaskRepository : IProjectTaskRepository
{
    private readonly List<ProjectTask> _pending = [];

    public List<ProjectTask> Saved { get; } = [];
    public int SaveChangesCalls { get; private set; }

    /// <summary>When true, the next TrySaveChangesAsync fails as if another request had just saved the same tag.</summary>
    public bool FailNextSaveWithNameConflict { get; set; }

    public Task AddAsync(ProjectTask task, CancellationToken ct)
    {
        _pending.Add(task);
        return Task.CompletedTask;
    }

    public Task SaveChangesAsync(CancellationToken ct)
    {
        SaveChangesCalls++;
        Saved.AddRange(_pending);
        _pending.Clear();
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