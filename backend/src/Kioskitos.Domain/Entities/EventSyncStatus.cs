namespace Kioskitos.Domain.Entities;

/// <summary>Whether the event already exists in the user's "Kioskitos" Google calendar.</summary>
public enum EventSyncStatus
{
    Synced,
    Pending
}

/// <summary>Why the last attempt to create the event in Google Calendar did not work.</summary>
public enum EventSyncError
{
    /// <summary>The user has not connected Google Calendar.</summary>
    NotConnected,

    /// <summary>The refresh token was revoked or expired: the user has to connect again.</summary>
    AuthorizationRevoked,

    /// <summary>The "Kioskitos" calendar was deleted in Google.</summary>
    CalendarNotFound,

    /// <summary>Google failed or could not be reached; retrying later may work.</summary>
    GoogleUnavailable
}
