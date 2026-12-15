using System.Security.Cryptography;
using Kioskitos.Application.GoogleCalendar;

namespace Kioskitos.API.Tests;

/// <summary>
/// Records the deletions and answers with <see cref="NextStatus"/>. <see cref="BeforeAnswer"/> runs
/// before answering, to simulate another request acting while Google is called.
/// </summary>
internal sealed class FakeGoogleCalendarEventDeleter : IGoogleCalendarEventDeleter
{
    public GoogleEventDeleteStatus NextStatus { get; set; } = GoogleEventDeleteStatus.Deleted;
    public Func<Task>? BeforeAnswer { get; set; }
    public List<(string RefreshToken, string CalendarId, string EventId)> Calls { get; } = [];

    public async Task<GoogleEventDeleteStatus> DeleteEventAsync(
        string refreshToken, string calendarId, string eventId, CancellationToken ct)
    {
        Calls.Add((refreshToken, calendarId, eventId));
        if (BeforeAnswer is not null)
        {
            await BeforeAnswer();
        }

        return NextStatus;
    }
}

/// <summary>Behaves as if the DataProtection keys changed: no stored token can be read.</summary>
internal sealed class UnreadableTokenProtector : ITokenProtector
{
    public string Protect(string plainText) => plainText;
    public string Unprotect(string protectedText) => throw new CryptographicException("The key was not found.");
}
