using System.Security.Cryptography;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.Events;

/// <summary>
/// Brings the user's "Kioskitos" Google calendar up to date with an event and records the outcome
/// on it: updates the Google event when there is one, creates it otherwise. Shared by creating,
/// editing and retrying. It never saves: the caller does.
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

        var data = new GoogleEventData(
            connection.CalendarId,
            calendarEvent.RequestedGoogleEventId,
            calendarEvent.GoogleSummary(linkName),
            calendarEvent.Description,
            calendarEvent.StartsAt,
            calendarEvent.EndsAt,
            calendarEvent.IsAllDay);

        if (calendarEvent.GoogleEventId is { } googleEventId)
        {
            var updated = await google.UpdateEventAsync(refreshToken, data with { EventId = googleEventId }, ct);
            switch (updated)
            {
                case GoogleEventUpdateStatus.Updated:
                    calendarEvent.MarkSynced(googleEventId);
                    return;
                case GoogleEventUpdateStatus.AuthorizationRevoked:
                    calendarEvent.MarkPending(EventSyncError.AuthorizationRevoked);
                    return;
                case GoogleEventUpdateStatus.Unavailable:
                    calendarEvent.MarkPending(EventSyncError.GoogleUnavailable);
                    return;
            }

            // Deleted in Google: create it again. Google may keep the ids of deleted events, so the
            // requested id (already used) could conflict; a new one is needed, and the event keeps
            // its old GoogleEventId until the insert works. If that insert reaches Google but its
            // answer is lost, the next retry creates another copy: rare, and visible to the user.
            data = data with { EventId = Guid.NewGuid().ToString("N") };
        }

        var result = await google.InsertEventAsync(refreshToken, data, ct);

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
