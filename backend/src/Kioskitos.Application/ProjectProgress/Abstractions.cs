using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectProgress;

public interface IProjectProgressReader
{
    /// <summary>
    /// Reads what the summary of a project needs, or null if the project does not exist or belongs
    /// to another user. At most <paramref name="upcomingLimit"/> upcoming tasks are returned.
    /// </summary>
    Task<ProjectProgressData?> ReadAsync(Guid userId, Guid projectId, int upcomingLimit, CancellationToken ct);
}

/// <summary>Raw data of the summary. The generic stage is not in <paramref name="Stages"/>, but its tasks are counted.</summary>
public sealed record ProjectProgressData(
    IReadOnlyList<StageRow> Stages,
    IReadOnlyList<TaskCountRow> TaskCounts,
    IReadOnlyList<UpcomingTaskDto> UpcomingTasks);

/// <summary>Named stage of the project.</summary>
public sealed record StageRow(Guid Id, string Name, int Position, ProjectStatus Status);

/// <summary>Number of tasks of a stage in a status. Combinations without tasks are left out.</summary>
public sealed record TaskCountRow(Guid StageId, ProjectStatus Status, int Count);
