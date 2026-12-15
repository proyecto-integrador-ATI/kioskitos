namespace Kioskitos.Domain.Entities;

public sealed class Project
{
    public const int NameMaxLength = 200;
    public const int TextMaxLength = 2000;

    private readonly List<ProjectTag> _tags = [];
    private readonly List<Stage> _stages = [];

    public Guid Id { get; private set; }
    public Guid UserId { get; private set; }
    public Guid ClientId { get; private set; }

    public string Name { get; private set; } = null!;
    public string? Description { get; private set; }
    public string? Objectives { get; private set; }
    public string? Scope { get; private set; }
    public ProjectStatus Status { get; private set; }
    public bool HasStages { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime? UpdatedAt { get; private set; }
    public DateOnly? DueDate { get; private set; }

    /// <summary>
    /// Bumped each time a stage is added or removed. Persisted as a concurrency token, so two
    /// requests that read the same stage list cannot both save positions computed from it: the
    /// second save fails and the service starts over from a fresh load.
    /// </summary>
    public int StagesVersion { get; private set; }

    /// <summary>
    /// Bumped each time the general data or the status changes. Clients send back the version they
    /// read, so an edit based on stale data is rejected instead of overwriting a newer save.
    /// Also persisted as a concurrency token, for saves that race between load and write.
    /// </summary>
    public int Version { get; private set; }

    public IReadOnlyCollection<ProjectTag> Tags => _tags.AsReadOnly();
    public IReadOnlyCollection<Stage> Stages => _stages.AsReadOnly();

    private Project() { } // EF Core

    /// <summary>
    /// Creates a project. When <paramref name="hasStages"/> is false a single generic
    /// stage is created with it; otherwise the project starts without stages.
    /// </summary>
    public Project(
        Guid userId,
        Guid clientId,
        string name,
        string? description,
        string? objectives,
        string? scope,
        bool hasStages,
        DateOnly? dueDate,
        ProjectStatus status = ProjectStatus.Planning)
    {
        if (userId == Guid.Empty)
        {
            throw new ArgumentException("The project must belong to a user.", nameof(userId));
        }

        Id = Guid.NewGuid();
        UserId = userId;
        SetDetails(clientId, name, description, objectives, scope, status, dueDate);
        HasStages = hasStages;
        CreatedAt = DateTime.UtcNow;

        if (!hasStages)
        {
            _stages.Add(Stage.CreateGeneric(Id));
        }
    }

    /// <summary>Associates a tag of the same user. Adding an already associated tag does nothing.</summary>
    public void AddTag(Tag tag)
    {
        ArgumentNullException.ThrowIfNull(tag);

        if (tag.UserId != UserId)
        {
            throw new InvalidOperationException("The tag belongs to another user.");
        }

        if (_tags.Any(t => t.TagId == tag.Id))
        {
            return;
        }

        _tags.Add(new ProjectTag(Id, tag));
    }

    /// <summary>
    /// Adds a named stage at the end. Only for projects with stages; the name must be of the
    /// same user and cannot be repeated in the project. Without <paramref name="details"/> the
    /// stage starts in planning with every optional field empty.
    /// </summary>
    public Stage AddStage(StageName stageName, StageDetails? details = null)
    {
        ArgumentNullException.ThrowIfNull(stageName);

        if (!HasStages)
        {
            throw new InvalidOperationException("A project without stages only has its generic stage.");
        }

        if (stageName.UserId != UserId)
        {
            throw new InvalidOperationException("The stage name belongs to another user.");
        }

        if (_stages.Any(s => s.StageNameId == stageName.Id))
        {
            throw new InvalidOperationException("The project already has a stage with that name.");
        }

        var stage = Stage.CreateNamed(Id, stageName, _stages.Count, details ?? StageDetails.Empty);
        _stages.Add(stage);
        StagesVersion++;
        return stage;
    }

    /// <summary>
    /// Replaces the type and details of one of the named stages. The generic stage of a project
    /// without stages cannot be edited. The new type must be of the same user and cannot be used
    /// by another stage of the project; keeping the current type is allowed.
    /// </summary>
    public Stage UpdateStage(Guid stageId, StageName stageName, StageDetails details)
    {
        ArgumentNullException.ThrowIfNull(stageName);
        ArgumentNullException.ThrowIfNull(details);

        var stage = _stages.FirstOrDefault(s => s.Id == stageId)
            ?? throw new ArgumentException("The project has no stage with that id.", nameof(stageId));

        if (stage.IsGeneric)
        {
            throw new InvalidOperationException("The generic stage cannot be edited.");
        }

        if (stageName.UserId != UserId)
        {
            throw new InvalidOperationException("The stage name belongs to another user.");
        }

        if (_stages.Any(s => s.Id != stageId && s.StageNameId == stageName.Id))
        {
            throw new InvalidOperationException("The project already has a stage with that name.");
        }

        stage.Update(stageName, details);
        return stage;
    }

    /// <summary>
    /// Removes one of the named stages; its tasks go with it through the database cascade.
    /// The generic stage of a project without stages cannot be removed. The remaining stages
    /// are renumbered so positions stay contiguous, because <see cref="AddStage"/> places a
    /// new stage at the current stage count.
    /// </summary>
    public Stage RemoveStage(Guid stageId)
    {
        var stage = _stages.FirstOrDefault(s => s.Id == stageId)
            ?? throw new ArgumentException("The project has no stage with that id.", nameof(stageId));

        if (stage.IsGeneric)
        {
            throw new InvalidOperationException("The generic stage cannot be removed.");
        }

        _stages.Remove(stage);

        // Ordered by the current position because EF does not guarantee the load order of the list.
        var position = 0;
        foreach (var remaining in _stages.OrderBy(s => s.Position).ToList())
        {
            remaining.MoveTo(position++);
        }

        StagesVersion++;
        return stage;
    }

    /// <summary>
    /// Replaces the general data of the project. Stages are not touched, so the
    /// execution records hanging from them stay as they are.
    /// </summary>
    public void UpdateDetails(
        Guid clientId,
        string name,
        string? description,
        string? objectives,
        string? scope,
        ProjectStatus status,
        DateOnly? dueDate)
    {
        SetDetails(clientId, name, description, objectives, scope, status, dueDate);
        Touch();
    }

    /// <summary>Changes only the status, leaving the rest of the general data as it is.</summary>
    public void ChangeStatus(ProjectStatus status)
    {
        if (!Enum.IsDefined(status))
        {
            throw new ArgumentOutOfRangeException(nameof(status), status, "Invalid project status.");
        }

        Status = status;
        Touch();
    }

    /// <summary>
    /// Leaves the project with exactly these tags. Kept tags are not re-added, so EF only
    /// deletes the dropped rows and inserts the new ones.
    /// </summary>
    public void ReplaceTags(IReadOnlyCollection<Tag> tags)
    {
        ArgumentNullException.ThrowIfNull(tags);

        // Checked before changing anything, so an invalid tag leaves the current ones untouched.
        if (tags.Any(t => t.UserId != UserId))
        {
            throw new InvalidOperationException("The tag belongs to another user.");
        }

        _tags.RemoveAll(pt => tags.All(t => t.Id != pt.TagId));

        foreach (var tag in tags)
        {
            AddTag(tag); // ignores tags the project already has
        }
    }

    private void SetDetails(
        Guid clientId,
        string name,
        string? description,
        string? objectives,
        string? scope,
        ProjectStatus status,
        DateOnly? dueDate)
    {
        if (clientId == Guid.Empty)
        {
            throw new ArgumentException("The project must belong to a client.", nameof(clientId));
        }

        if (string.IsNullOrWhiteSpace(name))
        {
            throw new ArgumentException("The project name is required.", nameof(name));
        }

        if (!Enum.IsDefined(status))
        {
            throw new ArgumentOutOfRangeException(nameof(status), status, "Invalid project status.");
        }

        ClientId = clientId;
        Name = name.Trim();
        Description = Normalize(description);
        Objectives = Normalize(objectives);
        Scope = Normalize(scope);
        Status = status;
        DueDate = dueDate;
    }

    private void Touch()
    {
        UpdatedAt = DateTime.UtcNow;
        Version++;
    }

    private static string? Normalize(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
