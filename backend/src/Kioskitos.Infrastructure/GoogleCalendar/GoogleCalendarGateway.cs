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
        catch (TokenResponseException ex)
        {
            // The access token is refreshed on demand: only invalid_grant means the refresh token was
            // revoked or expired. Other token errors (e.g. a Google outage) are temporary.
            return GoogleEventInsertResult.Failed(ex.Error?.Error == "invalid_grant"
                ? GoogleEventInsertStatus.AuthorizationRevoked
                : GoogleEventInsertStatus.Unavailable);
        }
        catch (GoogleApiException ex)
        {
            return ex.HttpStatusCode switch
            {
                // An earlier attempt already created it: the id is ours, so the event is in Google.
                HttpStatusCode.Conflict => GoogleEventInsertResult.Created(data.EventId),
                HttpStatusCode.NotFound => GoogleEventInsertResult.Failed(GoogleEventInsertStatus.CalendarNotFound),
                HttpStatusCode.Unauthorized => GoogleEventInsertResult.Failed(GoogleEventInsertStatus.AuthorizationRevoked),
                // 403 is also used for rate limits, which are temporary and need no new authorization.
                HttpStatusCode.Forbidden when !IsRateLimit(ex) =>
                    GoogleEventInsertResult.Failed(GoogleEventInsertStatus.AuthorizationRevoked),
                _ => GoogleEventInsertResult.Failed(GoogleEventInsertStatus.Unavailable)
            };
        }
        catch (Exception ex) when (ex is HttpRequestException || (ex is TaskCanceledException && !ct.IsCancellationRequested))
        {
            // No network, or an HttpClient timeout (not a cancelled request).
            return GoogleEventInsertResult.Failed(GoogleEventInsertStatus.Unavailable);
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
        catch (TokenResponseException ex)
        {
            return ex.Error?.Error == "invalid_grant"
                ? GoogleEventDeleteStatus.AuthorizationRevoked
                : GoogleEventDeleteStatus.Unavailable;
        }
        catch (GoogleApiException ex)
        {
            return ex.HttpStatusCode switch
            {
                // Already gone in Google (the event or its whole calendar): nothing is left to delete.
                HttpStatusCode.NotFound or HttpStatusCode.Gone => GoogleEventDeleteStatus.Deleted,
                HttpStatusCode.Unauthorized => GoogleEventDeleteStatus.AuthorizationRevoked,
                HttpStatusCode.Forbidden when !IsRateLimit(ex) => GoogleEventDeleteStatus.AuthorizationRevoked,
                _ => GoogleEventDeleteStatus.Unavailable
            };
        }
        catch (Exception ex) when (ex is HttpRequestException || (ex is TaskCanceledException && !ct.IsCancellationRequested))
        {
            return GoogleEventDeleteStatus.Unavailable;
        }
    }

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