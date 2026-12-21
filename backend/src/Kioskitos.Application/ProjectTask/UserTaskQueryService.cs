namespace Kioskitos.Application.ProjectTasks;

/// <summary>
/// Either a window of the calendar (From and To) or the unplanned list (Unplanned), never both.
/// </summary>
public sealed record UserTaskListQuery(DateTimeOffset? From, DateTimeOffset? To, bool Unplanned);

public enum UserTaskListError
{
    InvalidQuery
}

public sealed record UserTaskListResult(IReadOnlyList<UserTaskDto>? Tasks, UserTaskListError? Error)
{
    public bool Succeeded => Error is null;

    public static UserTaskListResult Success(IReadOnlyList<UserTaskDto> tasks) => new(tasks, null);
    public static UserTaskListResult Failure(UserTaskListError error) => new(null, error);
}

/// <summary>Tasks of every project of the user, for the planning screen.</summary>
public sealed class UserTaskQueryService(IUserTaskReader tasks)
{
    /// <summary>
    /// The longest window the calendar may ask for. The month view shows at most 6 weeks;
    /// the margin covers time zones, and the cap keeps a request from reading the whole history.
    /// </summary>
    public static readonly TimeSpan MaxWindow = TimeSpan.FromDays(62);

    /// <summary>
    /// Planned tasks of the window ordered by start, or unplanned tasks ordered by priority
    /// (highest first), then due date (closest first, undated last), then name.
    /// </summary>
    public async Task<UserTaskListResult> ListAsync(Guid userId, UserTaskListQuery query, CancellationToken ct)
    {
        var filter = ToFilter(query);
        if (filter is null)
        {
            return UserTaskListResult.Failure(UserTaskListError.InvalidQuery);
        }

        var found = await tasks.ListAsync(userId, filter, ct);

        // Sorted here and not in SQL: priority is stored as text, so the database would order it
        // alphabetically (High, Low, Medium) instead of by urgency. The lists are small.
        var sorted = filter.UnplannedOnly
            ? found
                .OrderByDescending(t => t.Priority)
                .ThenBy(t => t.DueDate is null)
                .ThenBy(t => t.DueDate)
                .ThenBy(t => t.Name, StringComparer.CurrentCultureIgnoreCase)
            : found
                .OrderBy(t => t.PlannedStart)
                .ThenBy(t => t.PlannedEnd)
                .ThenBy(t => t.Name, StringComparer.CurrentCultureIgnoreCase);

        return UserTaskListResult.Success(sorted.ThenBy(t => t.Id).ToList());
    }

    private static UserTaskFilter? ToFilter(UserTaskListQuery query)
    {
        if (query.Unplanned)
        {
            return query.From is null && query.To is null ? UserTaskFilter.Unplanned : null;
        }

        if (query.From is not { } from || query.To is not { } to || from >= to || to - from > MaxWindow)
        {
            return null;
        }

        return UserTaskFilter.PlannedBetween(from.UtcDateTime, to.UtcDateTime);
    }
}
