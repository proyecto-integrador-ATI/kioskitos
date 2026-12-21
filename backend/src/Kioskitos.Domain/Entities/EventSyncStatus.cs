namespace Kioskitos.Domain.Entities;

/// <summary>Whether the user's "Kioskitos" Google calendar has the latest version of the event.</summary>
public enum EventSyncStatus
{
    Synced,

    /// <summary>
    /// Not in Google yet, or edited since its last sync. With a GoogleEventId the Google event exists
    /// and the next sync updates it; without one, the next sync creates it.
    /// </summary>
    Pending
}

/// <summary>Why the last attempt to create or update the event in Google Calendar did not work.</summary>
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
