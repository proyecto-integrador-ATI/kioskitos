using System.ComponentModel.DataAnnotations;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Contracts;

public sealed record CreateProjectTaskRequest(
    // Required for projects with stages; omitted for projects without stages.
    Guid? StageId,
    [Required, MaxLength(ProjectTask.NameMaxLength)] string Name,
    [MaxLength(ProjectTask.TextMaxLength)] string? Description,
    ProjectStatus? Status,
    // Medium when omitted.
    TaskPriority? Priority,
    [Range(typeof(decimal), "0", "9999.99",
        ParseLimitsInInvariantCulture = true,
        ConvertValueInInvariantCulture = true)] decimal? EstimatedHours,
    DateOnly? DueDate,
    bool HasDeliverable,
    [MaxLength(ProjectTask.TextMaxLength)] string? Comments,
    // Each tag's length is validated by CreateProjectTaskService.
    List<string>? Tags);