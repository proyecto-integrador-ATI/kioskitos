using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

public sealed record EventLinkDto(EventLinkType Type, Guid Id, string? Name);

/// <summary>An event. For all-day events the dates are 00:00 UTC and EndsAt is exclusive.</summary>
public sealed record EventDto(
    Guid Id,
    string Title,
    string? Description,
    DateTime StartsAt,
    DateTime EndsAt,
    bool IsAllDay,
    bool IsDone,
    EventLinkDto? Link,
    EventSyncStatus SyncStatus,
    EventSyncError? SyncError,
    string? GoogleEventId,
    DateTime CreatedAt,
    DateTime UpdatedAt);

internal static class EventMappings
{
    public static EventDto ToDto(this CalendarEvent calendarEvent, string? linkName) => new(
        calendarEvent.Id,
        calendarEvent.Title,
        calendarEvent.Description,
        calendarEvent.StartsAt,
        calendarEvent.EndsAt,
        calendarEvent.IsAllDay,
        calendarEvent.IsDone,
        calendarEvent.Link is { } link ? new EventLinkDto(link.Type, link.Id, linkName) : null,
        calendarEvent.SyncStatus,
        calendarEvent.SyncError,
        calendarEvent.GoogleEventId,
        calendarEvent.CreatedAt,
        calendarEvent.UpdatedAt);

    /// <summary>Name of the event's linked entity, or null when it has no link.</summary>
    public static async Task<string?> LinkNameAsync(
        this IEventLinkResolver links, Guid userId, CalendarEvent calendarEvent, CancellationToken ct) =>
        calendarEvent.Link is { } link ? await links.ResolveNameAsync(userId, link, ct) : null;

    /// <summary>Title shown in Google: the link goes after the title, e.g. "Entrega · Website".</summary>
    public static string GoogleSummary(this CalendarEvent calendarEvent, string? linkName) =>
        string.IsNullOrWhiteSpace(linkName) ? calendarEvent.Title : $"{calendarEvent.Title} · {linkName}";
}
