using System.Security.Cryptography;

namespace Kioskitos.Application.GoogleCalendar;

public enum GoogleCalendarConnectionStatus
{
    NotConnected,
    Connected,
    NeedsReconnect
}

public enum GoogleCalendarStatusError
{
    GoogleUnavailable
}

public sealed record GoogleCalendarStatusResult(
    GoogleCalendarConnectionStatus? Status, string? CalendarId, GoogleCalendarStatusError? Error)
{
    public bool Succeeded => Error is null;

    public static GoogleCalendarStatusResult Success(GoogleCalendarConnectionStatus status, string? calendarId = null) =>
        new(status, calendarId, null);

    public static GoogleCalendarStatusResult Failure(GoogleCalendarStatusError error) => new(null, null, error);
}

public sealed class GoogleCalendarStatusService(
    IGoogleCalendarGateway google,
    ITokenProtector tokenProtector,
    IGoogleCalendarConnectionRepository connections)
{
    /// <summary>
    /// A stored connection is not enough to say it works: the refresh token may have expired or been
    /// revoked, or the calendar deleted in Google. So the token and the calendar are tested against Google.
    /// </summary>
    public async Task<GoogleCalendarStatusResult> GetStatusAsync(Guid userId, CancellationToken ct)
    {
        var connection = await connections.GetByUserIdAsync(userId, ct);
        if (connection is null)
        {
            return GoogleCalendarStatusResult.Success(GoogleCalendarConnectionStatus.NotConnected);
        }

        string refreshToken;
        try
        {
            refreshToken = tokenProtector.Unprotect(connection.EncryptedRefreshToken);
        }
        catch (CryptographicException)
        {
            // The DataProtection keys changed: the stored token is unusable.
            return GoogleCalendarStatusResult.Success(GoogleCalendarConnectionStatus.NeedsReconnect, connection.CalendarId);
        }

        return await google.CheckCalendarAsync(refreshToken, connection.CalendarId, ct) switch
        {
            GoogleCalendarCheckStatus.Available =>
                GoogleCalendarStatusResult.Success(GoogleCalendarConnectionStatus.Connected, connection.CalendarId),
            GoogleCalendarCheckStatus.Unavailable =>
                GoogleCalendarStatusResult.Failure(GoogleCalendarStatusError.GoogleUnavailable),
            _ => GoogleCalendarStatusResult.Success(GoogleCalendarConnectionStatus.NeedsReconnect, connection.CalendarId)
        };
    }
}
