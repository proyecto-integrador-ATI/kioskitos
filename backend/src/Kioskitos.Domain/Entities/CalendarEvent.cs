namespace Kioskitos.Domain.Entities;

/// <summary>
/// Event of a user's agenda, mirrored in their "Kioskitos" Google calendar. Named CalendarEvent
/// because "event" is a C# keyword. It is linked to at most one entity of the same user; the
/// upper levels (task → stage → project → client) are derived, not stored. Dates are UTC.
/// </summary>
public sealed class CalendarEvent
{
    public const int TitleMaxLength = 200;
    public const int DescriptionMaxLength = 2000;

    public Guid Id { get; private set; }
    public Guid UserId { get; private set; }

    public string Title { get; private set; } = null!;
    public string? Description { get; private set; }

    /// <summary>
    /// Start in UTC. For all-day events it is the first day at 00:00 UTC, standing for a date.
    /// </summary>
    public DateTime StartsAt { get; private set; }

    /// <summary>
    /// End in UTC, after <see cref="StartsAt"/>. For all-day events it is the day after the last
    /// one at 00:00 UTC (exclusive), the same convention Google Calendar uses.
    /// </summary>
    public DateTime EndsAt { get; private set; }

    public bool IsAllDay { get; private set; }
    public bool IsDone { get; private set; }

    public Guid? ClientId { get; private set; }
    public Guid? ProjectId { get; private set; }
    public Guid? StageId { get; private set; }
    public Guid? TaskId { get; private set; }

    public string? GoogleEventId { get; private set; }
    public EventSyncStatus SyncStatus { get; private set; }

    /// <summary>Reason of the last failed sync; null once synced.</summary>
    public EventSyncError? SyncError { get; private set; }

    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }

    /// <summary>The linked entity, if any. The linked entity may be deleted later, which unlinks the event.</summary>
    public EventLink? Link => (ClientId, ProjectId, StageId, TaskId) switch
    {
        ({ } id, _, _, _) => new EventLink(EventLinkType.Client, id),
        (_, { } id, _, _) => new EventLink(EventLinkType.Project, id),
        (_, _, { } id, _) => new EventLink(EventLinkType.Stage, id),
        (_, _, _, { } id) => new EventLink(EventLinkType.Task, id),
        _ => null
    };

    /// <summary>
    /// Id requested to Google for this event. Google accepts client ids made of 0-9 and a-v, so the
    /// Guid in hex fits; reusing it makes retries idempotent (a repeated insert gets a conflict).
    /// </summary>
    public string RequestedGoogleEventId => Id.ToString("N");

    private CalendarEvent() { } // EF Core

    /// <summary>
    /// Creates a pending event. The caller must check that <paramref name="link"/> points to an
    /// entity of the same user.
    /// </summary>
    public CalendarEvent(
        Guid userId,
        string title,
        string? description,
        DateTime startsAt,
        DateTime endsAt,
        bool isAllDay,
        EventLink? link)
    {
        if (userId == Guid.Empty)
        {
            throw new ArgumentException("The event must belong to a user.", nameof(userId));
        }

        if (string.IsNullOrWhiteSpace(title))
        {
            throw new ArgumentException("The event title is required.", nameof(title));
        }

        if (title.Trim().Length > TitleMaxLength)
        {
            throw new ArgumentException($"The event title cannot exceed {TitleMaxLength} characters.", nameof(title));
        }

        var normalizedDescription = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        if (normalizedDescription?.Length > DescriptionMaxLength)
        {
            throw new ArgumentException(
                $"The event description cannot exceed {DescriptionMaxLength} characters.", nameof(description));
        }

        EnsureValidDates(startsAt, endsAt, isAllDay);

        Id = Guid.NewGuid();
        UserId = userId;
        Title = title.Trim();
        Description = normalizedDescription;
        StartsAt = startsAt;
        EndsAt = endsAt;
        IsAllDay = isAllDay;
        SetLink(link);
        SyncStatus = EventSyncStatus.Pending;
        CreatedAt = DateTime.UtcNow;
        UpdatedAt = CreatedAt;
    }

    public void MarkSynced(string googleEventId)
    {
        if (string.IsNullOrWhiteSpace(googleEventId))
        {
            throw new ArgumentException("The Google event id is required.", nameof(googleEventId));
        }

        GoogleEventId = googleEventId;
        SyncStatus = EventSyncStatus.Synced;
        SyncError = null;
        UpdatedAt = DateTime.UtcNow;
    }

    public void MarkPending(EventSyncError error)
    {
        if (!Enum.IsDefined(error))
        {
            throw new ArgumentOutOfRangeException(nameof(error), error, "Invalid sync error.");
        }

        if (SyncStatus == EventSyncStatus.Synced)
        {
            throw new InvalidOperationException("The event is already in Google Calendar.");
        }

        SyncError = error;
        UpdatedAt = DateTime.UtcNow;
    }

    /// <summary>Whether a value can be the start or end of an all-day event: 00:00 UTC.</summary>
    public static bool IsDateOnly(DateTime value) =>
        value.Kind == DateTimeKind.Utc && value.TimeOfDay == TimeSpan.Zero;

    private void SetLink(EventLink? link)
    {
        if (link is not { } value)
        {
            return;
        }

        if (value.Id == Guid.Empty)
        {
            throw new ArgumentException("The linked entity id is required.", nameof(link));
        }

        // One column per kind keeps referential integrity and ON DELETE SET NULL (see KSK-34).
        switch (value.Type)
        {
            case EventLinkType.Client: ClientId = value.Id; break;
            case EventLinkType.Project: ProjectId = value.Id; break;
            case EventLinkType.Stage: StageId = value.Id; break;
            case EventLinkType.Task: TaskId = value.Id; break;
            default: throw new ArgumentOutOfRangeException(nameof(link), value.Type, "Invalid link type.");
        }
    }

    private static void EnsureValidDates(DateTime startsAt, DateTime endsAt, bool isAllDay)
    {
        if (startsAt.Kind != DateTimeKind.Utc || endsAt.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException("The event dates must be in UTC.");
        }

        if (endsAt <= startsAt)
        {
            throw new ArgumentException("The event must end after it starts.", nameof(endsAt));
        }

        if (isAllDay && (!IsDateOnly(startsAt) || !IsDateOnly(endsAt)))
        {
            throw new ArgumentException("All-day events start and end at 00:00 UTC.");
        }
    }
}
