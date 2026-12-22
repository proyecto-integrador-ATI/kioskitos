using Kioskitos.Application.Tags;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectTasks;

/// <summary>
/// A task. StageId is null when the task is in the generic stage, which is never exposed.
/// Plannings are its blocks of time, past and upcoming, ordered by start; empty if never planned.
/// </summary>
public sealed record ProjectTaskDto(
    Guid Id,
    Guid ProjectId,
    Guid? StageId,
    string Name,
    string? Description,
    ProjectStatus Status,
    TaskPriority Priority,
    decimal? EstimatedHours,
    decimal LoggedHours,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    DateOnly? DueDate,
    bool HasDeliverable,
    string? Comments,
    IReadOnlyList<TagDto> Tags,
    IReadOnlyList<TaskPlanningDto> Plannings);

/// <summary>Task row of a list: no long texts. StageId is null for the generic stage.</summary>
public sealed record ProjectTaskSummaryDto(
    Guid Id,
    Guid? StageId,
    string Name,
    ProjectStatus Status,
    TaskPriority Priority,
    decimal? EstimatedHours,
    decimal LoggedHours,
    DateTime CreatedAt,
    DateOnly? DueDate,
    bool HasDeliverable,
    IReadOnlyList<TagDto> Tags);

/// <summary>A block of time a task is planned in. Dates in UTC; for all-day blocks, dates at 00:00 with an exclusive end.</summary>
public sealed record TaskPlanningDto(Guid Id, DateTime StartsAt, DateTime EndsAt, bool IsAllDay);

internal static class ProjectTaskMappings
{
    public static TaskPlanningDto ToDto(this TaskPlanning planning) => new(
        planning.Id,
        planning.Slot.StartsAt,
        planning.Slot.EndsAt,
        planning.Slot.IsAllDay);

    public static ProjectTaskSummaryDto ToSummaryDto(this ProjectTask task, Stage stage) => new(
        task.Id,
        stage.IsGeneric ? null : stage.Id,
        task.Name,
        task.Status,
        task.Priority,
        task.EstimatedHours,
        task.LoggedHours,
        task.CreatedAt,
        task.DueDate,
        task.HasDeliverable,
        task.ToTagDtos());

    public static ProjectTaskDto ToDto(this ProjectTask task, Guid projectId, Stage stage) => new(
        task.Id,
        projectId,
        stage.IsGeneric ? null : stage.Id,
        task.Name,
        task.Description,
        task.Status,
        task.Priority,
        task.EstimatedHours,
        task.LoggedHours,
        task.CreatedAt,
        task.UpdatedAt,
        task.DueDate,
        task.HasDeliverable,
        task.Comments,
        task.ToTagDtos(),
        task.Plannings
            .OrderBy(p => p.Slot.StartsAt)
            .ThenBy(p => p.Slot.EndsAt)
            .Select(p => p.ToDto())
            .ToList());

    private static IReadOnlyList<TagDto> ToTagDtos(this ProjectTask task) => task.Tags
        .Select(tt => new TagDto(tt.Tag.Id, tt.Tag.Name))
        .OrderBy(t => t.Name, StringComparer.OrdinalIgnoreCase)
        .ToList();
}
/// <summary>
/// A task of any of the user's projects, with the names needed to show it outside its project.
/// StageId and StageName are null for the generic stage. In the calendar there is one per planned
/// block, so a task can come several times; PlanningId, PlannedStart, PlannedEnd and IsAllDay are
/// that block, in UTC. In the lists of tasks (to plan, pending) they are null and false.
/// </summary>
public sealed record UserTaskDto(
    Guid Id,
    string Name,
    Guid ProjectId,
    string ProjectName,
    string ClientName,
    Guid? StageId,
    string? StageName,
    ProjectStatus Status,
    TaskPriority Priority,
    DateOnly? DueDate,
    DateTime? PlannedStart,
    DateTime? PlannedEnd,
    Guid? PlanningId,
    bool IsAllDay,
    // Lets the planning screen suggest how long a block should be.
    decimal? EstimatedHours = null);
