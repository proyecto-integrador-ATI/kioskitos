namespace Kioskitos.Domain.Entities;

/// <summary>Kind of entity an event can be linked to.</summary>
public enum EventLinkType
{
    Client,
    Project,
    Stage,
    Task
}

/// <summary>The single entity an event is linked to.</summary>
public readonly record struct EventLink(EventLinkType Type, Guid Id);
