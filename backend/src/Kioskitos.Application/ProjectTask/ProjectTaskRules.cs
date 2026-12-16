using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectTasks;

/// <summary>Rules shared by creating and updating a task.</summary>
internal static class ProjectTaskRules
{
    public static bool IsValid(
        string name,
        string? description,
        string? comments,
        decimal? estimatedHours,
        ProjectStatus? status,
        TaskPriority? priority,
        IReadOnlyList<string> tagNames) =>
        !string.IsNullOrWhiteSpace(name)
        && name.Trim().Length <= ProjectTask.NameMaxLength
        && FitsText(description)
        && FitsText(comments)
        && estimatedHours is null or (>= 0 and <= ProjectTask.MaxHours)
        && (status is null || Enum.IsDefined(status.Value))
        && (priority is null || Enum.IsDefined(priority.Value))
        && tagNames.All(n => !string.IsNullOrWhiteSpace(n) && n.Trim().Length <= Tag.NameMaxLength);

    // With stages the user must pick one of the project's named stages.
    // Without stages the task goes to the generic stage, which the user never sees.
    public static Stage? FindStage(Project project, Guid? stageId)
    {
        if (project.HasStages)
        {
            return project.Stages.FirstOrDefault(s => s.Id == stageId && !s.IsGeneric);
        }

        return stageId is null ? project.Stages.FirstOrDefault(s => s.IsGeneric) : null;
    }

    private static bool FitsText(string? value) =>
        value is null || value.Trim().Length <= ProjectTask.TextMaxLength;
}
