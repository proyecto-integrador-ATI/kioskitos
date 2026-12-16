using System.ComponentModel.DataAnnotations;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Contracts;

/// <summary>
/// General data of a project. Stages are not part of it: they are not edited here.
/// </summary>
public sealed record UpdateProjectRequest(
    // Nullable so that a missing value is rejected instead of becoming its default.
    [Required] Guid? ClientId,
    [Required, MaxLength(Project.NameMaxLength)] string Name,
    [MaxLength(Project.TextMaxLength)] string? Description,
    [MaxLength(Project.TextMaxLength)] string? Objectives,
    [MaxLength(Project.TextMaxLength)] string? Scope,
    [Required] ProjectStatus? Status,
    DateOnly? DueDate,
    // Each tag's length is validated by UpdateProjectService.
    List<string>? Tags,
    // The version read with the project, so a save based on stale data is rejected.
    [Required] int? Version);

public sealed record ChangeProjectStatusRequest([Required] ProjectStatus? Status);