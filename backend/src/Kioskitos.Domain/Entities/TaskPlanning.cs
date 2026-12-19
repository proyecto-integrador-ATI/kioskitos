namespace Kioskitos.Domain.Entities;

/// <summary>
/// A block of time in which the user plans to work on a task. A task can have several, since it
/// is often done bit by bit on different days. Planning lives only in Kioskitos: it is never
/// synced with Google Calendar and does not change the task's status or due date.
/// It belongs to the <see cref="ProjectTask"/> aggregate: it is created, moved and removed through it.
/// </summary>
public sealed class TaskPlanning
{
    public Guid Id { get; private set; }
    public Guid TaskId { get; private set; }
    public TimeSlot Slot { get; private set; } = null!;
    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }

    private TaskPlanning() { } // EF Core

    internal TaskPlanning(Guid taskId, TimeSlot slot)
    {
        ArgumentNullException.ThrowIfNull(slot);

        Id = Guid.NewGuid();
        TaskId = taskId;
        Slot = slot;
        CreatedAt = DateTime.UtcNow;
        UpdatedAt = CreatedAt;
    }

    internal void Reschedule(TimeSlot slot)
    {
        ArgumentNullException.ThrowIfNull(slot);

        Slot = slot;
        UpdatedAt = DateTime.UtcNow;
    }
}
