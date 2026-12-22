using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class UserTaskQueryServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly DateTimeOffset Monday = new(2026, 12, 14, 3, 0, 0, TimeSpan.Zero);

    private readonly InMemoryUserTaskReader _reader = new();

    private UserTaskQueryService Service() => new(_reader);

    private static UserTaskDto Task(
        string name,
        TaskPriority priority = TaskPriority.Medium,
        DateOnly? dueDate = null,
        DateTime? plannedStart = null,
        double hours = 1,
        ProjectStatus status = ProjectStatus.Planning) =>
        new(Guid.NewGuid(), name, Guid.NewGuid(), "Identidad visual", "Luna Café", null, null, status, priority,
            dueDate, plannedStart, plannedStart?.AddHours(hours), plannedStart is null ? null : Guid.NewGuid(), false);

    private void Add(UserTaskDto task, Guid? userId = null, ProjectStatus projectStatus = ProjectStatus.InProgress) =>
        _reader.Rows.Add((userId ?? UserId, task, projectStatus));

    private Task<UserTaskListResult> Week() =>
        Service().ListAsync(UserId, new UserTaskListQuery(Monday, Monday.AddDays(7), false), CancellationToken.None);

    private Task<UserTaskListResult> Unplanned(DateTimeOffset? since = null) =>
        Service().ListAsync(UserId, new UserTaskListQuery(null, null, true, since), CancellationToken.None);

    private Task<UserTaskListResult> Pending() =>
        Service().ListAsync(UserId, new UserTaskListQuery(null, null, false, Pending: true), CancellationToken.None);

    [Fact]
    public async Task List_Window_PassesUtcBoundsAndSortsByStart()
    {
        var thursday = Monday.UtcDateTime.AddDays(3);
        Add(Task("Bocetos web", plannedStart: thursday.AddHours(9)));
        Add(Task("Relevar referencias", plannedStart: Monday.UtcDateTime.AddHours(9)));
        Add(Task("Banner", plannedStart: thursday.AddHours(9), hours: 0.5));

        var result = await Week();

        Assert.True(result.Succeeded);
        Assert.Equal(["Relevar referencias", "Banner", "Bocetos web"], result.Tasks!.Select(t => t.Name));
        Assert.Equal(UserTaskListKind.Planned, _reader.LastFilter!.Kind);
        Assert.Equal(Monday.UtcDateTime, _reader.LastFilter.From);
        Assert.Equal(DateTimeKind.Utc, _reader.LastFilter.From!.Value.Kind);
        Assert.Equal(Monday.UtcDateTime.AddDays(7), _reader.LastFilter.To);
    }

    [Fact]
    public async Task List_WindowWithOffset_ConvertsItToUtc()
    {
        var mondayInMontevideo = new DateTimeOffset(2026, 12, 14, 0, 0, 0, TimeSpan.FromHours(-3));

        await Service().ListAsync(
            UserId,
            new UserTaskListQuery(mondayInMontevideo, mondayInMontevideo.AddDays(7), false),
            CancellationToken.None);

        Assert.Equal(new DateTime(2026, 12, 14, 3, 0, 0, DateTimeKind.Utc), _reader.LastFilter!.From);
    }

    [Fact]
    public async Task List_Window_IncludesFinishedTasksAndOnlyTheUsers()
    {
        var start = Monday.UtcDateTime.AddHours(10);
        Add(Task("Entregado", plannedStart: start, status: ProjectStatus.Finished));
        Add(Task("Ajena", plannedStart: start), userId: Guid.NewGuid());

        var result = await Week();

        Assert.Equal(["Entregado"], result.Tasks!.Select(t => t.Name));
    }

    [Fact]
    public async Task List_Unplanned_SortsByPriorityThenDueDateThenName()
    {
        Add(Task("Ordenar archivos", TaskPriority.Low));
        Add(Task("Preparar manual", TaskPriority.Medium, new DateOnly(2026, 12, 22)));
        Add(Task("Sin fecha media", TaskPriority.Medium));
        Add(Task("maquetar contacto", TaskPriority.Medium, new DateOnly(2026, 12, 18)));
        Add(Task("Banner para redes", TaskPriority.High, new DateOnly(2026, 12, 14)));
        Add(Task("Ajustar manual", TaskPriority.High, new DateOnly(2026, 12, 8)));
        Add(Task("Armar paleta", TaskPriority.Medium, new DateOnly(2026, 12, 18)));

        var result = await Unplanned();

        Assert.True(result.Succeeded);
        Assert.Equal(UserTaskListKind.Unplanned, _reader.LastFilter!.Kind);
        Assert.Equal(
            ["Ajustar manual", "Banner para redes", "Armar paleta", "maquetar contacto", "Preparar manual",
                "Sin fecha media", "Ordenar archivos"],
            result.Tasks!.Select(t => t.Name));
    }

    [Fact]
    public async Task List_Unplanned_LeavesOutPlannedClosedTasksAndClosedProjects()
    {
        Add(Task("Pendiente"));
        Add(Task("Planificada", plannedStart: Monday.UtcDateTime));
        Add(Task("Terminada", status: ProjectStatus.Finished));
        Add(Task("Descartada", status: ProjectStatus.Discarded));
        Add(Task("De proyecto cerrado"), projectStatus: ProjectStatus.Finished);

        var result = await Unplanned();

        Assert.Equal(["Pendiente"], result.Tasks!.Select(t => t.Name));
    }

    [Fact]
    public async Task List_UnplannedWithSince_PassesItInUtc()
    {
        var startOfDayInMontevideo = new DateTimeOffset(2026, 12, 22, 0, 0, 0, TimeSpan.FromHours(-3));

        var result = await Unplanned(startOfDayInMontevideo);

        Assert.True(result.Succeeded);
        Assert.Equal(new DateTime(2026, 12, 22, 3, 0, 0, DateTimeKind.Utc), _reader.LastFilter!.Since);
        Assert.Equal(DateTimeKind.Utc, _reader.LastFilter.Since!.Value.Kind);
    }

    [Fact]
    public async Task List_UnplannedWithoutSince_UsesNow()
    {
        var before = DateTime.UtcNow;

        await Unplanned();

        var since = _reader.LastFilter!.Since!.Value;
        Assert.InRange(since, before, DateTime.UtcNow);
        Assert.Equal(DateTimeKind.Utc, since.Kind);
    }

    [Fact]
    public async Task List_Pending_SortsLikeTheUnplannedList()
    {
        Add(Task("Ordenar archivos", TaskPriority.Low));
        Add(Task("Banner para redes", TaskPriority.High, new DateOnly(2026, 12, 14)));
        Add(Task("Armar paleta", TaskPriority.Medium));

        var result = await Pending();

        Assert.True(result.Succeeded);
        Assert.Equal(UserTaskListKind.Pending, _reader.LastFilter!.Kind);
        Assert.Null(_reader.LastFilter.Since);
        Assert.Equal(["Banner para redes", "Armar paleta", "Ordenar archivos"], result.Tasks!.Select(t => t.Name));
    }

    public static TheoryData<DateTimeOffset?, DateTimeOffset?, bool, DateTimeOffset?, bool> InvalidQueries => new()
    {
        { null, null, false, null, false },                                 // no filter at all
        { Monday, null, false, null, false },                               // half a window
        { null, Monday, false, null, false },
        { Monday, Monday, false, null, false },                             // empty window
        { Monday.AddDays(7), Monday, false, null, false },                  // reversed window
        { Monday, Monday.AddDays(62).AddSeconds(1), false, null, false },   // longer than the cap
        { Monday, Monday.AddDays(7), true, null, false },                   // window and unplanned together
        { Monday, Monday.AddDays(7), false, Monday, false },                // since only goes with unplanned
        { null, null, false, Monday, false },
        { null, null, true, null, true },                                   // pending and unplanned together
        { Monday, Monday.AddDays(7), false, null, true },                   // pending and window together
        { null, null, false, Monday, true },                                // pending takes no since
    };

    [Theory]
    [MemberData(nameof(InvalidQueries))]
    public async Task List_WithInvalidQuery_ReturnsInvalidQueryWithoutReading(
        DateTimeOffset? from, DateTimeOffset? to, bool unplanned, DateTimeOffset? since, bool pending)
    {
        var result = await Service().ListAsync(
            UserId, new UserTaskListQuery(from, to, unplanned, since, pending), CancellationToken.None);

        Assert.Equal(UserTaskListError.InvalidQuery, result.Error);
        Assert.Null(_reader.LastFilter);
    }

    [Fact]
    public async Task List_WindowOfExactlyTheCap_IsAccepted()
    {
        var result = await Service().ListAsync(
            UserId, new UserTaskListQuery(Monday, Monday.Add(UserTaskQueryService.MaxWindow), false), CancellationToken.None);

        Assert.True(result.Succeeded);
    }
}
