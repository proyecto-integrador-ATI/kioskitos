using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class CalendarEventTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly DateTime Start = new(2026, 12, 22, 13, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Constructor_WithProjectLink_SetsOnlyThatColumnAndStartsPending()
    {
        var projectId = Guid.NewGuid();

        var calendarEvent = new CalendarEvent(
            UserId, "  Entrega  ", "  ", Start, Start.AddHours(1), false,
            new EventLink(EventLinkType.Project, projectId));

        Assert.Equal("Entrega", calendarEvent.Title);
        Assert.Null(calendarEvent.Description);
        Assert.Equal(projectId, calendarEvent.ProjectId);
        Assert.Null(calendarEvent.ClientId);
        Assert.Null(calendarEvent.StageId);
        Assert.Null(calendarEvent.TaskId);
        Assert.Equal(new EventLink(EventLinkType.Project, projectId), calendarEvent.Link);
        Assert.Equal(EventSyncStatus.Pending, calendarEvent.SyncStatus);
        Assert.Null(calendarEvent.GoogleEventId);
    }

    [Fact]
    public void Constructor_WithoutLink_HasNoLink()
    {
        var calendarEvent = new CalendarEvent(UserId, "Arreglar la compu", null, Start, Start.AddHours(1), false, null);

        Assert.Null(calendarEvent.Link);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-30)]
    public void Constructor_WhenEndIsNotAfterStart_Throws(int minutes)
    {
        Assert.Throws<ArgumentException>(() =>
            new CalendarEvent(UserId, "Reunión", null, Start, Start.AddMinutes(minutes), false, null));
    }

    [Fact]
    public void Constructor_AllDayWithTime_Throws()
    {
        Assert.Throws<ArgumentException>(() =>
            new CalendarEvent(UserId, "Entrega", null, Start, Start.AddDays(1), true, null));
    }

    [Fact]
    public void Constructor_WithLocalDates_Throws()
    {
        var local = DateTime.SpecifyKind(Start, DateTimeKind.Local);

        Assert.Throws<ArgumentException>(() =>
            new CalendarEvent(UserId, "Reunión", null, local, local.AddHours(1), false, null));
    }

    [Fact]
    public void MarkSynced_StoresGoogleIdAndClearsError()
    {
        var calendarEvent = new CalendarEvent(UserId, "Reunión", null, Start, Start.AddHours(1), false, null);
        calendarEvent.MarkPending(EventSyncError.GoogleUnavailable);

        calendarEvent.MarkSynced("google-id");

        Assert.Equal(EventSyncStatus.Synced, calendarEvent.SyncStatus);
        Assert.Equal("google-id", calendarEvent.GoogleEventId);
        Assert.Null(calendarEvent.SyncError);
    }

    [Fact]
    public void MarkPending_WhenAlreadySynced_Throws()
    {
        var calendarEvent = new CalendarEvent(UserId, "Reunión", null, Start, Start.AddHours(1), false, null);
        calendarEvent.MarkSynced("google-id");

        Assert.Throws<InvalidOperationException>(() => calendarEvent.MarkPending(EventSyncError.NotConnected));
    }

    [Fact]
    public void Update_OfASyncedEvent_ReplacesTheLinkAndLeavesItPendingWithItsGoogleId()
    {
        var calendarEvent = new CalendarEvent(
            UserId, "Entrega", "Archivos", Start, Start.AddHours(1), false, new EventLink(EventLinkType.Task, Guid.NewGuid()));
        calendarEvent.MarkSynced("google-id");
        var clientId = Guid.NewGuid();
        var day = new DateTime(2026, 12, 24, 0, 0, 0, DateTimeKind.Utc);

        calendarEvent.Update("  Reunión  ", "  ", day, day.AddDays(1), true, true, new EventLink(EventLinkType.Client, clientId));

        Assert.Equal("Reunión", calendarEvent.Title);
        Assert.Null(calendarEvent.Description);
        Assert.True(calendarEvent.IsAllDay);
        Assert.True(calendarEvent.IsDone);
        Assert.Equal(clientId, calendarEvent.ClientId);
        Assert.Null(calendarEvent.TaskId);
        Assert.Equal(EventSyncStatus.Pending, calendarEvent.SyncStatus);
        Assert.Null(calendarEvent.SyncError);
        Assert.Equal("google-id", calendarEvent.GoogleEventId);
    }

    [Fact]
    public void Update_WithInvalidData_ThrowsAndKeepsTheEvent()
    {
        var link = new EventLink(EventLinkType.Project, Guid.NewGuid());
        var calendarEvent = new CalendarEvent(UserId, "Entrega", null, Start, Start.AddHours(1), false, link);
        calendarEvent.MarkSynced("google-id");

        Assert.Throws<ArgumentException>(() =>
            calendarEvent.Update("Reunión", null, Start, Start, false, false, null));
        Assert.Throws<ArgumentException>(() =>
            calendarEvent.Update("Reunión", null, Start, Start.AddHours(1), false, false,
                new EventLink(EventLinkType.Client, Guid.Empty)));

        Assert.Equal("Entrega", calendarEvent.Title);
        Assert.Equal(link, calendarEvent.Link);
        Assert.Equal(EventSyncStatus.Synced, calendarEvent.SyncStatus);
    }

    [Fact]
    public void SetDone_KeepsTheSyncStatus()
    {
        var calendarEvent = new CalendarEvent(UserId, "Reunión", null, Start, Start.AddHours(1), false, null);
        calendarEvent.MarkSynced("google-id");

        calendarEvent.SetDone(true);

        Assert.True(calendarEvent.IsDone);
        Assert.Equal(EventSyncStatus.Synced, calendarEvent.SyncStatus);
    }

    [Fact]
    public void RequestedGoogleEventId_UsesOnlyCharactersGoogleAccepts()
    {
        var calendarEvent = new CalendarEvent(UserId, "Reunión", null, Start, Start.AddHours(1), false, null);

        // Google client ids: 5 to 1024 characters of base32hex (0-9, a-v).
        Assert.Matches("^[0-9a-v]{5,1024}$", calendarEvent.RequestedGoogleEventId);
    }
}
