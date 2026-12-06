namespace Kioskitos.Domain.Entities;

/// <summary>
/// Stage of a project. Projects without stages get a single generic stage
/// (<see cref="IsGeneric"/>) that is not shown to the user as a stage.
/// </summary>
public sealed class Stage
{
    public const int DescriptionMaxLength = 2000;

    /// <summary>Largest value the estimated_hours column (precision 8, scale 2) can hold.</summary>
    public const decimal EstimatedHoursMax = 999_999.99m;

    public Guid Id { get; private set; }
    public Guid ProjectId { get; private set; }
    public Guid? StageNameId { get; private set; }
    public StageName? StageName { get; private set; }

    /// <summary>Order of the stage inside its project, starting at 0.</summary>
    public int Position { get; private set; }

    public string? Description { get; private set; }
    public ProjectStatus Status { get; private set; }

    /// <summary>Whether the stage ends with something delivered to the client.</summary>
    public bool HasDeliverable { get; private set; }

    public decimal? EstimatedHours { get; private set; }
    public DateTime CreatedAt { get; private set; }

    /// <summary>Last time the user edited the stage; null while it was never edited.</summary>
    public DateTime? UpdatedAt { get; private set; }

    public DateOnly? DueDate { get; private set; }
    public bool IsGeneric { get; private set; }

    private Stage() { } // EF Core

    private Stage(Guid projectId, StageName? stageName, int position, bool isGeneric, StageDetails details)
    {
        Id = Guid.NewGuid();
        ProjectId = projectId;
        Position = position;
        CreatedAt = DateTime.UtcNow;
        IsGeneric = isGeneric;
        Apply(stageName, details);
    }

    /// <summary>Generic stage for projects without stages: every optional field stays empty.</summary>
    internal static Stage CreateGeneric(Guid projectId) =>
        new(projectId, stageName: null, position: 0, isGeneric: true, StageDetails.Empty);

    /// <summary>Named stage of a project with stages, created with its details.</summary>
    internal static Stage CreateNamed(Guid projectId, StageName stageName, int position, StageDetails details) =>
        new(projectId, stageName, position, isGeneric: false, details);

    /// <summary>
    /// Replaces the type and details of a named stage. The position, the tasks and their time
    /// records are left as they are. The rules that involve the other stages of the project
    /// are checked by <see cref="Project.UpdateStage"/>.
    /// </summary>
    internal void Update(StageName stageName, StageDetails details)
    {
        Apply(stageName, details);
        UpdatedAt = DateTime.UtcNow;
    }

    /// <summary>
    /// Changes the order of the stage inside its project. Only <see cref="Project.RemoveStage"/>
    /// calls it, to close the gap left by a removed stage, so it does not count as a user edit
    /// and <see cref="UpdatedAt"/> is not touched.
    /// </summary>
    internal void MoveTo(int position)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(position);
        Position = position;
    }

    /// <summary>Validates everything before assigning, so invalid data leaves the stage untouched.</summary>
    private void Apply(StageName? stageName, StageDetails details)
    {
        var description = string.IsNullOrWhiteSpace(details.Description) ? null : details.Description.Trim();

        if (description?.Length > DescriptionMaxLength)
        {
            throw new ArgumentException(
                $"The stage description cannot exceed {DescriptionMaxLength} characters.", nameof(details));
        }

        if (!Enum.IsDefined(details.Status))
        {
            throw new ArgumentOutOfRangeException(nameof(details), details.Status, "Invalid stage status.");
        }

        if (details.EstimatedHours is < 0 or > EstimatedHoursMax)
        {
            throw new ArgumentOutOfRangeException(
                nameof(details), details.EstimatedHours, $"The estimated hours must be between 0 and {EstimatedHoursMax}.");
        }

        StageNameId = stageName?.Id;
        StageName = stageName;
        Description = description;
        Status = details.Status;
        HasDeliverable = details.HasDeliverable;
        EstimatedHours = details.EstimatedHours;
        DueDate = details.DueDate;
    }
}

/// <summary>
/// Optional data of a stage. Stages created together with their project only carry a name,
/// so they use <see cref="Empty"/>; the details are filled when adding or editing a stage.
/// </summary>
public sealed record StageDetails(
    string? Description = null,
    ProjectStatus Status = ProjectStatus.Planning,
    decimal? EstimatedHours = null,
    DateOnly? DueDate = null,
    bool HasDeliverable = false)
{
    public static StageDetails Empty { get; } = new();
}
