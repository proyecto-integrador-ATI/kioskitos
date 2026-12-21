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
            dueDate, plannedStart, plannedStart?.AddHours(hours));

    private void Add(UserTaskDto task, Guid? userId = null, ProjectStatus projectStatus = ProjectStatus.InProgress) =>
        _reader.Rows.Add((userId ?? UserId, task, projectStatus));

    private Task<UserTaskListResult> Week() =>
        Service().ListAsync(UserId, new UserTaskListQuery(Monday, Monday.AddDays(7), false), CancellationToken.None);

    private Task<UserTaskListResult> Unplanned() =>
        Service().ListAsync(UserId, new UserTaskListQuery(null, null, true), CancellationToken.None);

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
        Assert.False(_reader.LastFilter!.UnplannedOnly);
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
        Assert.True(_reader.LastFilter!.UnplannedOnly);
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

    public static TheoryData<DateTimeOffset?, DateTimeOffset?, bool> InvalidQueries => new()
    {
        { null, null, false },                                      // no filter at all
        { Monday, null, false },                                    // half a window
        { null, Monday, false },
        { Monday, Monday, false },                                  // empty window
        { Monday.AddDays(7), Monday, false },                       // reversed window
        { Monday, Monday.AddDays(62).AddSeconds(1), false },        // longer than the cap
        { Monday, Monday.AddDays(7), true },                        // window and unplanned together
    };

    [Theory]
    [MemberData(nameof(InvalidQueries))]
    public async Task List_WithInvalidQuery_ReturnsInvalidQueryWithoutReading(
        DateTimeOffset? from, DateTimeOffset? to, bool unplanned)
    {
        var result = await Service().ListAsync(UserId, new UserTaskListQuery(from, to, unplanned), CancellationToken.None);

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
