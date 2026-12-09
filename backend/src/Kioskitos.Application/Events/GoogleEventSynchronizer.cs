using System.Security.Cryptography;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

/// <summary>
/// Creates an event in the user's "Kioskitos" Google calendar and records the outcome on it.
/// Shared by creating an event and retrying a pending one. It never saves: the caller does.
/// </summary>
public sealed class GoogleEventSynchronizer(
    IGoogleCalendarConnectionRepository connections,
    ITokenProtector tokenProtector,
    IGoogleCalendarEventGateway google)
{
    public async Task SyncAsync(CalendarEvent calendarEvent, string? linkName, CancellationToken ct)
    {
        var connection = await connections.GetByUserIdAsync(calendarEvent.UserId, ct);
        if (connection is null)
        {
            calendarEvent.MarkPending(EventSyncError.NotConnected);
            return;
        }

        string refreshToken;
        try
        {
            refreshToken = tokenProtector.Unprotect(connection.EncryptedRefreshToken);
        }
        catch (CryptographicException)
        {
            // The DataProtection keys changed: the stored token is unusable, so the user must reconnect.
            calendarEvent.MarkPending(EventSyncError.AuthorizationRevoked);
            return;
        }

        var result = await google.InsertEventAsync(refreshToken, new GoogleEventData(
            connection.CalendarId,
            calendarEvent.RequestedGoogleEventId,
            calendarEvent.GoogleSummary(linkName),
            calendarEvent.Description,
            calendarEvent.StartsAt,
            calendarEvent.EndsAt,
            calendarEvent.IsAllDay), ct);

        if (result.Status == GoogleEventInsertStatus.Created)
        {
            calendarEvent.MarkSynced(result.EventId!);
            return;
        }

        calendarEvent.MarkPending(result.Status switch
        {
            GoogleEventInsertStatus.AuthorizationRevoked => EventSyncError.AuthorizationRevoked,
            GoogleEventInsertStatus.CalendarNotFound => EventSyncError.CalendarNotFound,
            _ => EventSyncError.GoogleUnavailable
        });
    }
}
