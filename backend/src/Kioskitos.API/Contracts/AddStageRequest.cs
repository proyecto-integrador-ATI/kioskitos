using System.ComponentModel.DataAnnotations;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Contracts;

public sealed record AddStageRequest(
    // Name of the stage type. An existing one of the user is reused ignoring case; otherwise it is created.
    [Required, MaxLength(StageName.NameMaxLength)] string StageName,
    [MaxLength(Stage.DescriptionMaxLength)] string? Description,
    ProjectStatus? Status,
    // Its range (0 to Stage.EstimatedHoursMax) is validated by AddStageService.
    decimal? EstimatedHours,
    DateOnly? DueDate,
    bool HasDeliverable);
