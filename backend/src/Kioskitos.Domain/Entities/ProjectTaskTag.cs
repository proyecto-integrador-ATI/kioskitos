namespace Kioskitos.Domain.Entities;

/// <summary>Join entity between <see cref="ProjectTask"/> and <see cref="Tag"/>.</summary>
public sealed class ProjectTaskTag
{
    public Guid TaskId { get; private set; }
    public Guid TagId { get; private set; }
    public Tag Tag { get; private set; } = null!;

    private ProjectTaskTag() { } // EF Core

    // Internal: task tags are only created through ProjectTask.AddTag.
    internal ProjectTaskTag(Guid taskId, Tag tag)
    {
        TaskId = taskId;
        TagId = tag.Id;
        Tag = tag;
    }
}