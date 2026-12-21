using System.Security.Cryptography;
using Kioskitos.Application.GoogleCalendar;

namespace Kioskitos.Application.Events;

public enum DeleteEventError
{
    EventNotFound,
    GoogleReconnectRequired,
    GoogleUnavailable,
    EventChanged
}

public sealed record DeleteEventResult(DeleteEventError? Error)
{
    public bool Succeeded => Error is null;

    public static DeleteEventResult Success() => new((DeleteEventError?)null);
    public static DeleteEventResult Failure(DeleteEventError error) => new(error);
}

/// <summary>
/// Deletes an event in Kioskitos and in Google Calendar. Google goes first: when it fails the event
/// is kept, so no event is left in Google without its Kioskitos counterpart.
/// </summary>
public sealed class DeleteEventService(
    ICalendarEventRepository events,
    IGoogleCalendarConnectionRepository connections,
    ITokenProtector tokenProtector,
    IGoogleCalendarEventDeleter google)
{
    public async Task<DeleteEventResult> DeleteAsync(Guid userId, Guid eventId, CancellationToken ct)
    {
        var calendarEvent = await events.FindForUpdateAsync(userId, eventId, ct);
        if (calendarEvent is null)
        {
            return DeleteEventResult.Failure(DeleteEventError.EventNotFound);
        }

        // A pending event never reached Google, so there is nothing to delete there.
        if (calendarEvent.GoogleEventId is { } googleEventId
            && await DeleteInGoogleAsync(userId, googleEventId, ct) is { } googleError)
        {
            return DeleteEventResult.Failure(googleError);
        }

        events.Remove(calendarEvent);
        if (await events.TrySaveChangesAsync(ct))
        {
            return DeleteEventResult.Success();
        }

        // Another request changed or deleted the event after it was read. If it is already gone, the
        // goal is met; if it was edited, the user should see the change before deleting it.
        return await events.GetByIdAsync(userId, eventId, ct) is null
            ? DeleteEventResult.Success()
            : DeleteEventResult.Failure(DeleteEventError.EventChanged);
    }

    /// <summary>Returns null when the event is no longer in Google, or why it could not be deleted.</summary>
    private async Task<DeleteEventError?> DeleteInGoogleAsync(Guid userId, string googleEventId, CancellationToken ct)
    {
        var connection = await connections.GetByUserIdAsync(userId, ct);
        if (connection is null)
        {
            return DeleteEventError.GoogleReconnectRequired;
        }

        string refreshToken;
        try
        {
            refreshToken = tokenProtector.Unprotect(connection.EncryptedRefreshToken);
        }
        catch (CryptographicException)
        {
            // The DataProtection keys changed: the stored token is unusable, so the user must reconnect.
            return DeleteEventError.GoogleReconnectRequired;
        }

        var status = await google.DeleteEventAsync(refreshToken, connection.CalendarId, googleEventId, ct);

        return status switch
        {
            GoogleEventDeleteStatus.Deleted => null,
            GoogleEventDeleteStatus.AuthorizationRevoked => DeleteEventError.GoogleReconnectRequired,
            _ => DeleteEventError.GoogleUnavailable
        };
    }
}
