using System.ComponentModel.DataAnnotations;
using Kioskitos.Application.Projects;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Contracts;

/// <summary>Body of a stage, to add it to a project or to send it inside a new project.</summary>
public sealed record StageRequest(
    // Name of the stage type. An existing one of the user is reused ignoring case; otherwise it is created.
    [Required, MaxLength(StageName.NameMaxLength)] string StageName,
    [MaxLength(Stage.DescriptionMaxLength)] string? Description,
    ProjectStatus? Status,
    // Its range (0 to Stage.EstimatedHoursMax) is validated by the services.
    decimal? EstimatedHours,
    DateOnly? DueDate,
    bool HasDeliverable)
{
    public StageInput ToInput() =>
        new(StageName, Description, Status, EstimatedHours, DueDate, HasDeliverable);
}
