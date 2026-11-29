using Kioskitos.Application.Tags;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectTasks;

/// <summary>A task. StageId is null when the task is in the generic stage, which is never exposed.</summary>
public sealed record ProjectTaskDto(
    Guid Id,
    Guid ProjectId,
    Guid? StageId,
    string Name,
    string? Description,
    ProjectStatus Status,
    decimal? EstimatedHours,
    decimal LoggedHours,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    DateOnly? DueDate,
    bool HasDeliverable,
    string? Comments,
    IReadOnlyList<TagDto> Tags);

internal static class ProjectTaskMappings
{
    public static ProjectTaskDto ToDto(this ProjectTask task, Guid projectId, Stage stage) => new(
        task.Id,
        projectId,
        stage.IsGeneric ? null : stage.Id,
        task.Name,
        task.Description,
        task.Status,
        task.EstimatedHours,
        task.LoggedHours,
        task.CreatedAt,
        task.UpdatedAt,
        task.DueDate,
        task.HasDeliverable,
        task.Comments,
        task.Tags
            .Select(tt => new TagDto(tt.Tag.Id, tt.Tag.Name))
            .OrderBy(t => t.Name, StringComparer.OrdinalIgnoreCase)
            .ToList());
}