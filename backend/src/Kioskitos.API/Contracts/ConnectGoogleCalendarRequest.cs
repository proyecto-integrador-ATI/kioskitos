using System.ComponentModel.DataAnnotations;
using Kioskitos.Application.GoogleCalendar;

namespace Kioskitos.API.Contracts;

public sealed record ConnectGoogleCalendarRequest([Required] string Code);

public sealed record ConnectGoogleCalendarResponse(string CalendarId, bool Connected);

public sealed record GoogleCalendarStatusResponse(GoogleCalendarConnectionStatus Status, string? CalendarId);