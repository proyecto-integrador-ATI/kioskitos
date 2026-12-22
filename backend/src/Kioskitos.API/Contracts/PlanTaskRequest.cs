namespace Kioskitos.API.Contracts;

/// <summary>
/// Body to plan a task in a block of time, or to move a block. The dates follow <see cref="CreateEventRequest"/>.
/// </summary>
public sealed record PlanTaskRequest(
    // Required; checked in the controller so a missing start gets an errorCode too.
    // For all-day blocks: the first day at 00:00 UTC.
    DateTimeOffset? StartsAt,
    // Required unless IsAllDay. For all-day blocks: the day after the last one at 00:00 UTC (exclusive).
    DateTimeOffset? EndsAt,
    bool IsAllDay);
