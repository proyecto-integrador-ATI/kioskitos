using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

/// <summary>Checks shared by creating and editing an event, so both accept the same data.</summary>
internal static class EventRules
{
    public static bool IsValidData(string? title, string? description, EventLink? link) =>
        !string.IsNullOrWhiteSpace(title)
        && title.Trim().Length <= CalendarEvent.TitleMaxLength
        && (description is null || description.Trim().Length <= CalendarEvent.DescriptionMaxLength)
        && (link is null || (Enum.IsDefined(link.Value.Type) && link.Value.Id != Guid.Empty));
}
