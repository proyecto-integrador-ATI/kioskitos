namespace Kioskitos.Domain.Entities;

/// <summary>
/// Task inside a stage. Named ProjectTask so it does not clash with System.Threading.Tasks.Task.
/// The project is reached through the stage, so it is not stored twice.
/// </summary>
public sealed class ProjectTask
{
    public const int NameMaxLength = 200;
    public const int TextMaxLength = 2000;
    public const decimal MaxHours = 9999.99m;

    private readonly List<ProjectTaskTag> _tags = [];
    private readonly List<TaskPlanning> _plannings = [];

    public Guid Id { get; private set; }
    public Guid StageId { get; private set; }

    public string Name { get; private set; } = null!;
    public string? Description { get; private set; }
    public ProjectStatus Status { get; private set; }
    public TaskPriority Priority { get; private set; }
    public decimal? EstimatedHours { get; private set; }

    /// <summary>Hours logged on the task. Stays at 0 until time logging exists.</summary>
    public decimal LoggedHours { get; private set; }

    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }
    public DateOnly? DueDate { get; private set; }
    public bool HasDeliverable { get; private set; }
    public string? Comments { get; private set; }

    /// <summary>Start of the slot the task is planned in, in UTC. Null while the task is unplanned.</summary>
    public DateTime? PlannedStart { get; private set; }

    /// <summary>End of the planned slot, in UTC, after <see cref="PlannedStart"/>. Set together with it.</summary>
    public DateTime? PlannedEnd { get; private set; }

    public bool IsPlanned => PlannedStart is not null;

    public IReadOnlyCollection<ProjectTaskTag> Tags => _tags.AsReadOnly();

    /// <summary>The blocks of time the task is planned in, in no particular order.</summary>
    public IReadOnlyCollection<TaskPlanning> Plannings => _plannings.AsReadOnly();

    private ProjectTask() { } // EF Core

    public ProjectTask(
        Guid stageId,
        string name,
        string? description,
        decimal? estimatedHours,
        DateOnly? dueDate,
        bool hasDeliverable,
        string? comments,
        ProjectStatus status = ProjectStatus.Planning,
        TaskPriority priority = TaskPriority.Medium)
    {
        if (stageId == Guid.Empty)
        {
            throw new ArgumentException("The task must belong to a stage.", nameof(stageId));
        }

        if (string.IsNullOrWhiteSpace(name))
        {
            throw new ArgumentException("The task name is required.", nameof(name));
        }

        if (estimatedHours is < 0 or > MaxHours)
        {
            throw new ArgumentOutOfRangeException(nameof(estimatedHours), estimatedHours, "Invalid estimated hours.");
        }

        EnsureValidStatus(status);
        EnsureValidPriority(priority);

        Id = Guid.NewGuid();
        StageId = stageId;
        Name = name.Trim();
        Description = Normalize(description);
        Status = status;
        Priority = priority;
        EstimatedHours = estimatedHours;
        LoggedHours = 0;
        CreatedAt = DateTime.UtcNow;
        UpdatedAt = CreatedAt;
        DueDate = dueDate;
        HasDeliverable = hasDeliverable;
        Comments = Normalize(comments);
    }

    /// <summary>
    /// Replaces the editable data. LoggedHours is left alone: it only changes through time logging.
    /// The caller must check that the new stage belongs to the same project.
    /// </summary>
    public void Update(
        Guid stageId,
        string name,
        string? description,
        ProjectStatus status,
        TaskPriority priority,
        decimal? estimatedHours,
        DateOnly? dueDate,
        bool hasDeliverable,
        string? comments)
    {
        if (stageId == Guid.Empty)
        {
            throw new ArgumentException("The task must belong to a stage.", nameof(stageId));
        }

        if (string.IsNullOrWhiteSpace(name))
        {
            throw new ArgumentException("The task name is required.", nameof(name));
        }

        if (estimatedHours is < 0 or > MaxHours)
        {
            throw new ArgumentOutOfRangeException(nameof(estimatedHours), estimatedHours, "Invalid estimated hours.");
        }

        EnsureValidStatus(status);
        EnsureValidPriority(priority);

        StageId = stageId;
        Name = name.Trim();
        Description = Normalize(description);
        Status = status;
        Priority = priority;
        EstimatedHours = estimatedHours;
        DueDate = dueDate;
        HasDeliverable = hasDeliverable;
        Comments = Normalize(comments);
        Touch();
    }

    public void ChangeStatus(ProjectStatus status)
    {
        EnsureValidStatus(status);

        Status = status;
        Touch();
    }

    /// <summary>Places the task in a time slot. Planning an already planned task moves it.</summary>
    public void Plan(DateTime start, DateTime end)
    {
        // UTC only, like events, so the calendar can compare tasks and events without guessing time zones.
        if (start.Kind != DateTimeKind.Utc || end.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException("The planned slot must be in UTC.");
        }

        if (end <= start)
        {
            throw new ArgumentException("The planned slot must end after it starts.", nameof(end));
        }

        PlannedStart = start;
        PlannedEnd = end;
        Touch();
    }

    /// <summary>Takes the task out of the calendar. Unplanning an unplanned task does nothing.</summary>
    public void Unplan()
    {
        if (!IsPlanned)
        {
            return;
        }

        PlannedStart = null;
        PlannedEnd = null;
        Touch();
    }

    /// <summary>
    /// Adds a block of time to work on the task. Earlier blocks are kept: a task can be planned
    /// several times. The status and due date are not touched.
    /// </summary>
    public TaskPlanning Plan(TimeSlot slot)
    {
        var planning = new TaskPlanning(Id, slot);
        _plannings.Add(planning);
        Touch();

        return planning;
    }

    /// <summary>The block with this id, or null if the task has none.</summary>
    public TaskPlanning? FindPlanning(Guid planningId) =>
        _plannings.FirstOrDefault(p => p.Id == planningId);

    /// <summary>
    /// Moves one block to a new slot. The caller must check that the block exists, with
    /// <see cref="FindPlanning"/>: an unknown id is a bug, not an expected failure.
    /// </summary>
    public void Reschedule(Guid planningId, TimeSlot slot)
    {
        GetPlanning(planningId).Reschedule(slot);
        Touch();
    }

    /// <summary>Removes one block. Same rule as <see cref="Reschedule"/> for an unknown id.</summary>
    public void RemovePlanning(Guid planningId)
    {
        _plannings.Remove(GetPlanning(planningId));
        Touch();
    }

    /// <summary>
    /// Whether some block ends after <paramref name="since"/>. With the start of the user's day it
    /// tells a task still waiting to be worked on from one whose blocks are all in the past.
    /// </summary>
    public bool HasPlanningFrom(DateTime since)
    {
        if (since.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException("The date must be in UTC.", nameof(since));
        }

        return _plannings.Any(p => p.Slot.EndsAt > since);
    }

    /// <summary>
    /// Leaves the task with exactly these tags: keeps the ones it already had, adds the new ones and
    /// drops the rest. Same rule as <see cref="AddTag"/>: only tags of the project's owner.
    /// </summary>
    public void ReplaceTags(IEnumerable<Tag> tags)
    {
        var replacement = tags.ToList();
        var keptIds = replacement.Select(t => t.Id).ToHashSet();

        _tags.RemoveAll(tt => !keptIds.Contains(tt.TagId));

        foreach (var tag in replacement)
        {
            AddTag(tag);
        }

        Touch();
    }

    /// <summary>
    /// Associates a tag. Adding an already associated tag does nothing. The task has no user of
    /// its own, so the caller must only pass tags of the project's owner.
    /// </summary>
    public void AddTag(Tag tag)
    {
        ArgumentNullException.ThrowIfNull(tag);

        if (_tags.Any(t => t.TagId == tag.Id))
        {
            return;
        }

        _tags.Add(new ProjectTaskTag(Id, tag));
    }

    private void Touch() => UpdatedAt = DateTime.UtcNow;

    private TaskPlanning GetPlanning(Guid planningId) =>
        FindPlanning(planningId)
        ?? throw new InvalidOperationException($"The task has no planning {planningId}.");

    private static void EnsureValidStatus(ProjectStatus status)
    {
        if (!Enum.IsDefined(status))
        {
            throw new ArgumentOutOfRangeException(nameof(status), status, "Invalid task status.");
        }
    }

    private static void EnsureValidPriority(TaskPriority priority)
    {
        if (!Enum.IsDefined(priority))
        {
            throw new ArgumentOutOfRangeException(nameof(priority), priority, "Invalid task priority.");
        }
    }

    private static string? Normalize(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}