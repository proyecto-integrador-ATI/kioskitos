using System.Security.Cryptography;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.GoogleCalendar;

public enum ConnectGoogleCalendarError
{
    InvalidCode,
    MissingCalendarScope,
    MissingRefreshToken,
    GoogleUnavailable
}

public sealed record ConnectGoogleCalendarResult(string? CalendarId, ConnectGoogleCalendarError? Error)
{
    public bool Succeeded => Error is null;

    public static ConnectGoogleCalendarResult Success(string calendarId) => new(calendarId, null);
    public static ConnectGoogleCalendarResult Failure(ConnectGoogleCalendarError error) => new(null, error);
}

public sealed class ConnectGoogleCalendarService(
    IGoogleCalendarGateway google,
    ITokenProtector tokenProtector,
    IGoogleCalendarConnectionRepository connections)
{
    public const string CalendarName = "Kioskitos";

    public async Task<ConnectGoogleCalendarResult> ConnectAsync(
        Guid userId, string code, CancellationToken ct)
    {
        var tokens = await google.ExchangeCodeAsync(code, ct);
        if (tokens is null)
        {
            return ConnectGoogleCalendarResult.Failure(ConnectGoogleCalendarError.InvalidCode);
        }

        // Google lets users grant only some permissions: check that the Calendar one was granted.
        if (!tokens.GrantedScopes.Contains(GoogleCalendarScopes.AppCreated))
        {
            return ConnectGoogleCalendarResult.Failure(ConnectGoogleCalendarError.MissingCalendarScope);
        }

        var grantedScopes = string.Join(' ', tokens.GrantedScopes);
        var existing = await connections.GetByUserIdAsync(userId, ct);

        if (existing is not null)
        {
            return await ReconnectAsync(existing, tokens.RefreshToken, grantedScopes, ct);
        }

        if (string.IsNullOrWhiteSpace(tokens.RefreshToken))
        {
            return ConnectGoogleCalendarResult.Failure(ConnectGoogleCalendarError.MissingRefreshToken);
        }

        // RF 03.01: create the secondary "Kioskitos" calendar.
        var calendarId = await google.CreateCalendarAsync(tokens.RefreshToken, CalendarName, ct);

        var connection = new GoogleCalendarConnection(
            userId, tokenProtector.Protect(tokens.RefreshToken), calendarId, grantedScopes);

        await connections.AddAsync(connection, ct);
        await connections.SaveChangesAsync(ct);

        return ConnectGoogleCalendarResult.Success(calendarId);
    }

    /// <summary>
    /// Keeps the existing "Kioskitos" calendar instead of creating a second one, unless it was
    /// deleted in Google: then a new one is created and its id replaces the stored one.
    /// </summary>
    private async Task<ConnectGoogleCalendarResult> ReconnectAsync(
        GoogleCalendarConnection existing, string? newRefreshToken, string grantedScopes, CancellationToken ct)
    {
        // Google only sends a refresh token the first time consent is given.
        var hasNewToken = !string.IsNullOrWhiteSpace(newRefreshToken);
        var refreshToken = hasNewToken ? newRefreshToken : TryUnprotect(existing.EncryptedRefreshToken);
        if (refreshToken is null)
        {
            return ConnectGoogleCalendarResult.Failure(ConnectGoogleCalendarError.MissingRefreshToken);
        }

        var check = await google.CheckCalendarAsync(refreshToken, existing.CalendarId, ct);

        // The stored token no longer works and Google did not send a new one: only removing the
        // app's access in Google makes it ask for consent again and return a refresh token.
        if (check == GoogleCalendarCheckStatus.AuthorizationRevoked)
        {
            return ConnectGoogleCalendarResult.Failure(ConnectGoogleCalendarError.MissingRefreshToken);
        }

        // Without an answer from Google it is unknown whether the calendar still exists, so the
        // connection cannot be reported as working (it would keep a deleted calendar's id).
        if (check == GoogleCalendarCheckStatus.Unavailable)
        {
            return ConnectGoogleCalendarResult.Failure(ConnectGoogleCalendarError.GoogleUnavailable);
        }

        if (check == GoogleCalendarCheckStatus.CalendarNotFound)
        {
            existing.ReplaceCalendar(await google.CreateCalendarAsync(refreshToken, CalendarName, ct));
        }

        if (hasNewToken)
        {
            existing.UpdateCredentials(tokenProtector.Protect(refreshToken), grantedScopes);
        }

        await connections.SaveChangesAsync(ct);

        return ConnectGoogleCalendarResult.Success(existing.CalendarId);
    }

    private string? TryUnprotect(string protectedText)
    {
        try
        {
            return tokenProtector.Unprotect(protectedText);
        }
        catch (CryptographicException)
        {
            // The DataProtection keys changed: the stored token is unusable.
            return null;
        }
    }
}