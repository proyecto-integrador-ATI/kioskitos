namespace Kioskitos.Domain.Entities;

/// <summary>
/// How urgent a task is. Stored as a string, so ordering by it in SQL is alphabetical:
/// queries that sort by priority must map it to a rank explicitly.
/// </summary>
public enum TaskPriority
{
    Low,
    Medium,
    High
}
