using System.ComponentModel.DataAnnotations;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Contracts;

public sealed record CreateEventRequest(
    [Required, MaxLength(CalendarEvent.TitleMaxLength)] string Title,
    [MaxLength(CalendarEvent.DescriptionMaxLength)] string? Description,
    // For all-day events: the first day at 00:00 UTC.
    [Required] DateTimeOffset? StartsAt,
    // Required unless IsAllDay. For all-day events: the day after the last one at 00:00 UTC (exclusive).
    DateTimeOffset? EndsAt,
    bool IsAllDay,
    // Omitted for an event without a link.
    EventLinkRequest? Link);

public sealed record EventLinkRequest([Required] EventLinkType? Type, [Required] Guid? Id);
