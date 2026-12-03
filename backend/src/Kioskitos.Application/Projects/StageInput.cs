using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Projects;

/// <summary>
/// Data of a stage sent by the user, both when creating a project with its stages and when
/// adding a stage later. The stage type is given by name: an existing one is reused ignoring case.
/// </summary>
public sealed record StageInput(
    string StageName,
    string? Description = null,
    ProjectStatus? Status = null,
    decimal? EstimatedHours = null,
    DateOnly? DueDate = null,
    bool HasDeliverable = false)
{
    /// <summary>
    /// Mirrors the domain rules (Stage, StageName) so invalid input is answered with an
    /// "invalid data" error instead of an exception.
    /// </summary>
    public bool IsValid() =>
        !string.IsNullOrWhiteSpace(StageName)
        && StageName.Trim().Length <= Domain.Entities.StageName.NameMaxLength
        && (Description is null || Description.Trim().Length <= Stage.DescriptionMaxLength)
        && (Status is null || Enum.IsDefined(Status.Value))
        && EstimatedHours is null or (>= 0 and <= Stage.EstimatedHoursMax);

    public StageDetails ToDetails() =>
        new(Description, Status ?? ProjectStatus.Planning, EstimatedHours, DueDate, HasDeliverable);
}
