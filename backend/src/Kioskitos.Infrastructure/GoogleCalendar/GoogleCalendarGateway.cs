using System.Globalization;
using System.Net;
using Google;
using Google.Apis.Auth.OAuth2;
using Google.Apis.Auth.OAuth2.Flows;
using Google.Apis.Auth.OAuth2.Responses;
using Google.Apis.Calendar.v3;
using Google.Apis.Services;
using Kioskitos.Application.GoogleCalendar;
using Kioskitos.Infrastructure.Auth;
using Microsoft.Extensions.Options;
using GoogleCalendarModel = Google.Apis.Calendar.v3.Data.Calendar;
using GoogleEvent = Google.Apis.Calendar.v3.Data.Event;
using GoogleEventDateTime = Google.Apis.Calendar.v3.Data.EventDateTime;

namespace Kioskitos.Infrastructure.GoogleCalendar;

public sealed class GoogleCalendarGateway(IOptions<GoogleOptions> options)
    : IGoogleCalendarGateway, IGoogleCalendarEventGateway, IGoogleCalendarEventDeleter
{
    // With Google Identity Services in popup mode, the redirect_uri for the exchange is "postmessage".
    private const string PopupRedirectUri = "postmessage";

    // The library requires a user identifier for its token store; nothing is stored here.
    private const string FlowUserId = "kioskitos";

    // Every user is assumed to be in Uruguay for now (see README, "Time zone"). Supporting other
    // countries needs a time zone per user, used here and when creating the calendar.
    private const string TimeZone = "America/Montevideo";

    public async Task<GoogleTokenResult?> ExchangeCodeAsync(string code, CancellationToken ct)
    {
        try
        {
            using var flow = CreateFlow();
            var token = await flow.ExchangeCodeForTokenAsync(FlowUserId, code, PopupRedirectUri, ct);

            var scopes = (token.Scope ?? "")
                .Split(' ', StringSplitOptions.RemoveEmptyEntries);

            return new GoogleTokenResult(token.RefreshToken, scopes);
        }
        catch (TokenResponseException)
        {
            return null;
        }
    }

    public async Task<string> CreateCalendarAsync(string refreshToken, string name, CancellationToken ct)
    {
        using var flow = CreateFlow();
        using var calendarService = CreateCalendarService(flow, refreshToken);

        var created = await calendarService.Calendars
            .Insert(new GoogleCalendarModel { Summary = name, TimeZone = TimeZone })
            .ExecuteAsync(ct);

        return created.Id;
    }

    public async Task<GoogleEventInsertResult> InsertEventAsync(
        string refreshToken, GoogleEventData data, CancellationToken ct)
    {
        try
        {
            using var flow = CreateFlow();
            using var calendarService = CreateCalendarService(flow, refreshToken);

            var created = await calendarService.Events
                .Insert(ToGoogleEvent(data), data.CalendarId)
                .ExecuteAsync(ct);

            return GoogleEventInsertResult.Created(created.Id);
        }
        catch (GoogleApiException ex) when (ex.HttpStatusCode == HttpStatusCode.Conflict)
        {
            // An earlier attempt already created it: the id is ours, so the event is in Google.
            return GoogleEventInsertResult.Created(data.EventId);
        }
        catch (Exception ex) when (ClassifyFailure(ex, ct) is { } failure)
        {
            return GoogleEventInsertResult.Failed(failure switch
            {
                GoogleCalendarCheckStatus.AuthorizationRevoked => GoogleEventInsertStatus.AuthorizationRevoked,
                GoogleCalendarCheckStatus.CalendarNotFound => GoogleEventInsertStatus.CalendarNotFound,
                _ => GoogleEventInsertStatus.Unavailable
            });
        }
    }

    public async Task<GoogleEventUpdateStatus> UpdateEventAsync(
        string refreshToken, GoogleEventData data, CancellationToken ct)
    {
        try
        {
            using var flow = CreateFlow();
            using var calendarService = CreateCalendarService(flow, refreshToken);

            var googleEvent = ToGoogleEvent(data);
            // An event deleted in Google stays "cancelled" (in its trash) for a while: confirming it
            // brings it back, instead of updating an event the user cannot see.
            googleEvent.Status = "confirmed";

            // Update (PUT) rather than patch: patch merges nested objects, so switching between an
            // all-day and a timed event would leave both a date and a dateTime in start and end.
            await calendarService.Events
                .Update(googleEvent, data.CalendarId, data.EventId)
                .ExecuteAsync(ct);

            return GoogleEventUpdateStatus.Updated;
        }
        catch (Exception ex) when (ClassifyFailure(ex, ct) is { } failure)
        {
            // 404/410 here means the event (or its calendar) is gone, which the caller handles as NotFound.
            return failure switch
            {
                GoogleCalendarCheckStatus.CalendarNotFound => GoogleEventUpdateStatus.NotFound,
                GoogleCalendarCheckStatus.AuthorizationRevoked => GoogleEventUpdateStatus.AuthorizationRevoked,
                _ => GoogleEventUpdateStatus.Unavailable
            };
        }
    }

    public async Task<GoogleEventDeleteStatus> DeleteEventAsync(
        string refreshToken, string calendarId, string eventId, CancellationToken ct)
    {
        try
        {
            using var flow = CreateFlow();
            using var calendarService = CreateCalendarService(flow, refreshToken);

            await calendarService.Events.Delete(calendarId, eventId).ExecuteAsync(ct);

            return GoogleEventDeleteStatus.Deleted;
        }
        catch (Exception ex) when (ClassifyFailure(ex, ct) is { } failure)
        {
            return failure switch
            {
                // Already gone in Google (the event or its whole calendar): nothing is left to delete.
                GoogleCalendarCheckStatus.CalendarNotFound => GoogleEventDeleteStatus.Deleted,
                GoogleCalendarCheckStatus.AuthorizationRevoked => GoogleEventDeleteStatus.AuthorizationRevoked,
                _ => GoogleEventDeleteStatus.Unavailable
            };
        }
    }

    public async Task<GoogleCalendarCheckStatus> CheckCalendarAsync(
        string refreshToken, string calendarId, CancellationToken ct)
    {
        try
        {
            using var flow = CreateFlow();
            using var calendarService = CreateCalendarService(flow, refreshToken);

            // Getting the calendar refreshes the access token first, so it also tests the refresh token.
            await calendarService.Calendars.Get(calendarId).ExecuteAsync(ct);

            return GoogleCalendarCheckStatus.Available;
        }
        catch (Exception ex) when (ClassifyFailure(ex, ct) is { } failure)
        {
            return failure;
        }
    }

    /// <summary>
    /// Maps a Google call failure to why it failed, or null for an unexpected exception that should
    /// propagate. Never returns <see cref="GoogleCalendarCheckStatus.Available"/>.
    /// </summary>
    private static GoogleCalendarCheckStatus? ClassifyFailure(Exception ex, CancellationToken ct) => ex switch
    {
        // The access token is refreshed on demand: only invalid_grant means the refresh token was
        // revoked or expired. Other token errors (e.g. a Google outage) are temporary.
        TokenResponseException tokenError => tokenError.Error?.Error == "invalid_grant"
            ? GoogleCalendarCheckStatus.AuthorizationRevoked
            : GoogleCalendarCheckStatus.Unavailable,
        GoogleApiException { HttpStatusCode: HttpStatusCode.NotFound or HttpStatusCode.Gone } =>
            GoogleCalendarCheckStatus.CalendarNotFound,
        GoogleApiException { HttpStatusCode: HttpStatusCode.Unauthorized } =>
            GoogleCalendarCheckStatus.AuthorizationRevoked,
        // 403 is also used for rate limits, which are temporary and need no new authorization.
        GoogleApiException { HttpStatusCode: HttpStatusCode.Forbidden } apiError when !IsRateLimit(apiError) =>
            GoogleCalendarCheckStatus.AuthorizationRevoked,
        GoogleApiException => GoogleCalendarCheckStatus.Unavailable,
        // No network, or an HttpClient timeout (not a cancelled request).
        HttpRequestException => GoogleCalendarCheckStatus.Unavailable,
        TaskCanceledException when !ct.IsCancellationRequested => GoogleCalendarCheckStatus.Unavailable,
        _ => null
    };

    private static bool IsRateLimit(GoogleApiException ex) =>
        ex.Error?.Errors?.Any(e => e.Reason?.Contains("RateLimit", StringComparison.OrdinalIgnoreCase) == true) == true;

    private static GoogleEvent ToGoogleEvent(GoogleEventData data) => new()
    {
        Id = data.EventId,
        Summary = data.Summary,
        Description = data.Description,
        Start = ToGoogleDateTime(data.StartsAt, data.IsAllDay),
        End = ToGoogleDateTime(data.EndsAt, data.IsAllDay)
    };

    // All-day events travel as dates; timed ones as UTC instants shown in the user's time zone.
    private static GoogleEventDateTime ToGoogleDateTime(DateTime value, bool isAllDay) => isAllDay
        ? new GoogleEventDateTime { Date = value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) }
        : new GoogleEventDateTime
        {
            DateTimeDateTimeOffset = new DateTimeOffset(DateTime.SpecifyKind(value, DateTimeKind.Utc)),
            TimeZone = TimeZone
        };

    private static CalendarService CreateCalendarService(GoogleAuthorizationCodeFlow flow, string refreshToken) =>
        new(new BaseClientService.Initializer
        {
            HttpClientInitializer = new UserCredential(flow, FlowUserId, new TokenResponse { RefreshToken = refreshToken }),
            ApplicationName = "Kioskitos"
        });

    private GoogleAuthorizationCodeFlow CreateFlow() => new(new GoogleAuthorizationCodeFlow.Initializer
    {
        ClientSecrets = new ClientSecrets
        {
            ClientId = options.Value.ClientId,
            ClientSecret = options.Value.ClientSecret
        },
        Scopes = [GoogleCalendarScopes.AppCreated]
    });
}