using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectProgress;

/// <summary>Progress of a project. Stages is empty for projects without stages.</summary>
public sealed record ProjectProgressDto(
    TaskProgressDto Tasks,
    IReadOnlyList<StageProgressDto> Stages,
    IReadOnlyList<UpcomingTaskDto> UpcomingTasks);

/// <summary>Finished tasks over the total. Discarded tasks only appear in ByStatus.</summary>
public sealed record TaskProgressDto(
    int Finished,
    int Total,
    int Percentage,
    IReadOnlyList<TaskStatusCountDto> ByStatus);

public sealed record TaskStatusCountDto(ProjectStatus Status, int Count);

public sealed record StageProgressDto(
    Guid Id,
    string Name,
    ProjectStatus Status,
    int Finished,
    int Total,
    int Percentage);

/// <summary>
/// Pending task with a due date; StageName is null for the generic stage. The client tells the
/// overdue ones, because "today" depends on the user's time zone.
/// </summary>
public sealed record UpcomingTaskDto(Guid Id, string Name, string? StageName, DateOnly DueDate);
