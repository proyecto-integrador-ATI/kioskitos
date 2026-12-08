using Kioskitos.Application.Events;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class EventQueryServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly DateTime Today = new(2026, 12, 10, 3, 0, 0, DateTimeKind.Utc);

    private readonly InMemoryCalendarEventRepository _events = new();
    private readonly FakeEventLinkResolver _links = new();

    private EventQueryService CreateService() => new(_events, _links);

    private CalendarEvent Saved(string title, DateTime startsAt, EventLink? link = null, Guid? userId = null)
    {
        var calendarEvent = new CalendarEvent(userId ?? UserId, title, null, startsAt, startsAt.AddHours(1), false, link);
        _events.Saved.Add(calendarEvent);
        return calendarEvent;
    }

    private static EventListQuery Query(
        DateTimeOffset? from = null, DateTimeOffset? to = null, EventLink? link = null, int? limit = null) =>
        new(from, to, link, limit);

    [Fact]
    public async Task List_FromToday_ReturnsUpcomingEventsInOrderWithTheirLinks()
    {
        var projectId = Guid.NewGuid();
        var project = _links.Add(UserId, EventLinkType.Project, "Website", projectId);
        Saved("Later", Today.AddDays(3), project);
        Saved("Yesterday", Today.AddDays(-1));
        Saved("Sooner", Today.AddHours(2));
        Saved("Foreign", Today.AddHours(1), userId: Guid.NewGuid());

        var result = await CreateService().ListAsync(UserId, Query(from: Today), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(["Sooner", "Later"], result.Events!.Select(e => e.Title));
        var later = result.Events![1];
        Assert.Equal("Website", later.Link!.Name);
        Assert.Equal(projectId, later.Link.ProjectId);
    }

    [Fact]
    public async Task List_ResolvesAllTheLinksOfThePageInOneLookup()
    {
        Saved("A", Today, _links.Add(UserId, EventLinkType.Client, "Luna Café"));
        Saved("B", Today.AddHours(1), _links.Add(UserId, EventLinkType.Task, "Wireframes", Guid.NewGuid()));
        Saved("C", Today.AddHours(2));

        await CreateService().ListAsync(UserId, Query(), CancellationToken.None);

        Assert.Equal(1, _links.Calls);
    }

    [Fact]
    public async Task List_ByLink_ReturnsItsEvents()
    {
        var task = _links.Add(UserId, EventLinkType.Task, "Wireframes", Guid.NewGuid());
        Saved("Review", Today, task);
        Saved("Other", Today);

        var result = await CreateService().ListAsync(UserId, Query(link: task), CancellationToken.None);

        Assert.Equal("Review", Assert.Single(result.Events!).Title);
    }

    [Fact]
    public async Task List_ByAnotherUsersEntity_ReturnsLinkNotFound()
    {
        var foreign = _links.Add(Guid.NewGuid(), EventLinkType.Project, "Foreign");

        var result = await CreateService().ListAsync(UserId, Query(link: foreign), CancellationToken.None);

        Assert.Equal(EventListError.LinkNotFound, result.Error);
    }

    [Fact]
    public async Task List_AppliesTheLimit()
    {
        for (var i = 0; i < 5; i++) Saved($"E{i}", Today.AddHours(i));

        var result = await CreateService().ListAsync(UserId, Query(limit: 2), CancellationToken.None);

        Assert.Equal(["E0", "E1"], result.Events!.Select(e => e.Title));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(EventQueryService.MaxLimit + 1)]
    public async Task List_WithLimitOutOfRange_ReturnsInvalidQuery(int limit)
    {
        var result = await CreateService().ListAsync(UserId, Query(limit: limit), CancellationToken.None);

        Assert.Equal(EventListError.InvalidQuery, result.Error);
    }

    [Fact]
    public async Task List_WithFromAfterTo_ReturnsInvalidQuery()
    {
        var result = await CreateService().ListAsync(
            UserId, Query(from: Today, to: Today.AddDays(-1)), CancellationToken.None);

        Assert.Equal(EventListError.InvalidQuery, result.Error);
    }
}
