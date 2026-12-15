using System.ComponentModel.DataAnnotations;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Contracts;

/// <summary>Body to edit an event. It replaces all its data; the dates follow <see cref="CreateEventRequest"/>.</summary>
public sealed record UpdateEventRequest(
    [Required, MaxLength(CalendarEvent.TitleMaxLength)] string Title,
    [MaxLength(CalendarEvent.DescriptionMaxLength)] string? Description,
    [Required] DateTimeOffset? StartsAt,
    DateTimeOffset? EndsAt,
    bool IsAllDay,
    bool IsDone,
    // Omitted (or null) to remove the link.
    EventLinkRequest? Link);

public sealed record SetEventDoneRequest([Required] bool? IsDone);
