using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

/// <summary>Linked entity. ProjectId is set for projects, stages and tasks, whose pages need it.</summary>
public sealed record EventLinkDto(EventLinkType Type, Guid Id, string? Name, Guid? ProjectId);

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
    public static EventDto ToDto(this CalendarEvent calendarEvent, EventLinkInfo? linkInfo) => new(
        calendarEvent.Id,
        calendarEvent.Title,
        calendarEvent.Description,
        calendarEvent.StartsAt,
        calendarEvent.EndsAt,
        calendarEvent.IsAllDay,
        calendarEvent.IsDone,
        calendarEvent.Link is { } link ? new EventLinkDto(link.Type, link.Id, linkInfo?.Name, linkInfo?.ProjectId) : null,
        calendarEvent.SyncStatus,
        calendarEvent.SyncError,
        calendarEvent.GoogleEventId,
        calendarEvent.CreatedAt,
        calendarEvent.UpdatedAt);

    /// <summary>The linked entity of one link, or null when it was not found.</summary>
    public static async Task<EventLinkInfo?> ResolveAsync(
        this IEventLinkResolver links, Guid userId, EventLink link, CancellationToken ct) =>
        (await links.ResolveAsync(userId, [link], ct)).GetValueOrDefault(link);

    /// <summary>The event's linked entity, or null when it has no link.</summary>
    public static async Task<EventLinkInfo?> LinkOfAsync(
        this IEventLinkResolver links, Guid userId, CalendarEvent calendarEvent, CancellationToken ct) =>
        calendarEvent.Link is { } link ? await links.ResolveAsync(userId, link, ct) : null;

    /// <summary>Title shown in Google: the link goes after the title, e.g. "Entrega · Website".</summary>
    public static string GoogleSummary(this CalendarEvent calendarEvent, string? linkName) =>
        string.IsNullOrWhiteSpace(linkName) ? calendarEvent.Title : $"{calendarEvent.Title} · {linkName}";
}
