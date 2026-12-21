using System.ComponentModel.DataAnnotations;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Contracts;

/// <summary>Body to update a task. LoggedHours is not here: it only changes through time logging.</summary>
public sealed record UpdateProjectTaskRequest(
    // Required for projects with stages; omitted for projects without stages.
    Guid? StageId,
    [Required, MaxLength(ProjectTask.NameMaxLength)] string Name,
    [MaxLength(ProjectTask.TextMaxLength)] string? Description,
    [Required] ProjectStatus? Status,
    // Required like the status: a full update never resets the priority behind the user's back.
    [Required] TaskPriority? Priority,
    [Range(typeof(decimal), "0", "9999.99",
        ParseLimitsInInvariantCulture = true,
        ConvertValueInInvariantCulture = true)] decimal? EstimatedHours,
    DateOnly? DueDate,
    bool HasDeliverable,
    [MaxLength(ProjectTask.TextMaxLength)] string? Comments,
    // Each tag's length is validated by UpdateProjectTaskService.
    List<string>? Tags);

public sealed record ChangeProjectTaskStatusRequest([Required] ProjectStatus? Status);
