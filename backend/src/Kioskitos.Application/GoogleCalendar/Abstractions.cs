using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.GoogleCalendar;

public static class GoogleCalendarScopes
{
    // Only allows creating secondary calendars and managing the ones the app created (least privilege).
    public const string AppCreated = "https://www.googleapis.com/auth/calendar.app.created";
}

public sealed record GoogleTokenResult(string? RefreshToken, IReadOnlyCollection<string> GrantedScopes);

public interface IGoogleCalendarGateway
{
    /// <summary>Exchanges the authorization code for tokens. Returns null if the code is invalid.</summary>
    Task<GoogleTokenResult?> ExchangeCodeAsync(string code, CancellationToken ct);

    /// <summary>Creates a secondary calendar and returns its id.</summary>
    Task<string> CreateCalendarAsync(string refreshToken, string name, CancellationToken ct);

    /// <summary>
    /// Checks that the refresh token still works and that the calendar still exists.
    /// Google failures are returned as a status instead of thrown.
    /// </summary>
    Task<GoogleCalendarCheckStatus> CheckCalendarAsync(string refreshToken, string calendarId, CancellationToken ct);
}

public enum GoogleCalendarCheckStatus
{
    Available,
    AuthorizationRevoked,
    CalendarNotFound,
    Unavailable
}

/// <summary>
/// Event to create or update in Google. On insert, <see cref="EventId"/> is chosen by Kioskitos so a
/// repeated insert is detected; on update it is the existing Google event. For all-day events the
/// dates are 00:00 UTC and <see cref="EndsAt"/> is exclusive.
/// </summary>
public sealed record GoogleEventData(
    string CalendarId,
    string EventId,
    string Summary,
    string? Description,
    DateTime StartsAt,
    DateTime EndsAt,
    bool IsAllDay);

public enum GoogleEventInsertStatus
{
    Created,
    AuthorizationRevoked,
    CalendarNotFound,
    Unavailable
}

public sealed record GoogleEventInsertResult(GoogleEventInsertStatus Status, string? EventId)
{
    public static GoogleEventInsertResult Created(string eventId) => new(GoogleEventInsertStatus.Created, eventId);
    public static GoogleEventInsertResult Failed(GoogleEventInsertStatus status) => new(status, null);
}

public enum GoogleEventUpdateStatus
{
    Updated,

    /// <summary>The event, or its calendar, no longer exists in Google (404 or 410).</summary>
    NotFound,
    AuthorizationRevoked,
    Unavailable
}

public interface IGoogleCalendarEventGateway
{
    /// <summary>
    /// Creates the event in the calendar, refreshing the access token with the refresh token.
    /// Google failures are returned as a status instead of thrown, so the event can stay pending.
    /// </summary>
    Task<GoogleEventInsertResult> InsertEventAsync(string refreshToken, GoogleEventData data, CancellationToken ct);

    /// <summary>
    /// Replaces the Google event <see cref="GoogleEventData.EventId"/> with the data. An event the user
    /// deleted in Google but that is still in its trash is restored. Failures are returned as a status.
    /// </summary>
    Task<GoogleEventUpdateStatus> UpdateEventAsync(string refreshToken, GoogleEventData data, CancellationToken ct);
}

public enum GoogleEventDeleteStatus
{
    Deleted,
    AuthorizationRevoked,
    Unavailable
}

public interface IGoogleCalendarEventDeleter
{
    /// <summary>
    /// Deletes the event from the calendar. An event that is no longer in Google (404/410) counts
    /// as deleted. Google failures are returned as a status instead of thrown.
    /// </summary>
    Task<GoogleEventDeleteStatus> DeleteEventAsync(
        string refreshToken, string calendarId, string eventId, CancellationToken ct);
}

public interface ITokenProtector
{
    string Protect(string plainText);
    string Unprotect(string protectedText);
}

public interface IGoogleCalendarConnectionRepository
{
    Task<GoogleCalendarConnection?> GetByUserIdAsync(Guid userId, CancellationToken ct);
    Task AddAsync(GoogleCalendarConnection connection, CancellationToken ct);
    Task SaveChangesAsync(CancellationToken ct);
}