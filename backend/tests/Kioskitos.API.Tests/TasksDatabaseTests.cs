using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Kioskitos.API.Tests;

/// <summary>Checks the SQL of <see cref="UserTaskReader"/> against the real database.</summary>
public sealed class TasksDatabaseTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    // A week in UTC: [Monday 03:00, next Monday 03:00), Montevideo's midnights.
    private static readonly DateTime WeekStart = new(2026, 12, 14, 3, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime WeekEnd = WeekStart.AddDays(7);

    [RequiresDatabaseFact]
    public async Task ListPlanned_ReturnsTheUsersTasksOverlappingTheWindowWithNames()
    {
        var seed = new Seed();
        var inside = seed.AddTask(seed.Design, "Dentro", WeekStart.AddDays(2).AddHours(7), hours: 2);
        var crossingStart = seed.AddTask(seed.Design, "Cruza el inicio", WeekStart.AddHours(-1), hours: 2);
        var crossingEnd = seed.AddTask(seed.Generic, "Cruza el fin", WeekEnd.AddHours(-1), hours: 2);
        var finished = seed.AddTask(seed.Design, "Terminada", WeekStart.AddDays(1), status: ProjectStatus.Finished);
        seed.AddTask(seed.Design, "Termina justo al empezar", WeekStart.AddHours(-1), hours: 1);
        seed.AddTask(seed.Design, "Empieza justo al terminar", WeekEnd, hours: 1);
        seed.AddTask(seed.Design, "Sin planificar");
        seed.AddTask(seed.Foreign, "Ajena", WeekStart.AddDays(1));
        await seed.SaveAsync(factory);

        try
        {
            var found = await ReadAsync(seed.User.Id, UserTaskFilter.PlannedBetween(WeekStart, WeekEnd));

            Assert.Equal(
                new[] { inside.Id, crossingStart.Id, crossingEnd.Id, finished.Id }.Order(),
                found.Select(t => t.Id).Order());

            var named = found.Single(t => t.Id == inside.Id);
            Assert.Equal(seed.Project.Id, named.ProjectId);
            Assert.Equal("Website", named.ProjectName);
            Assert.Equal("Luna Café", named.ClientName);
            Assert.Equal(seed.Design.Id, named.StageId);
            Assert.Equal("Design", named.StageName);
            Assert.Equal(TaskPriority.High, named.Priority);
            Assert.Equal(WeekStart.AddDays(2).AddHours(7), named.PlannedStart);
            Assert.Equal(DateTimeKind.Utc, named.PlannedStart!.Value.Kind);
            Assert.Equal(WeekStart.AddDays(2).AddHours(9), named.PlannedEnd);

            // Touching the window's edges is not overlapping: "Termina justo al empezar" and
            // "Empieza justo al terminar" are left out, as are the unplanned and foreign tasks.

            // The generic stage of a project without stages is never exposed.
            var generic = found.Single(t => t.Id == crossingEnd.Id);
            Assert.Equal("Logo", generic.ProjectName);
            Assert.Null(generic.StageId);
            Assert.Null(generic.StageName);
        }
        finally
        {
            await seed.CleanUpAsync(factory);
        }
    }

    [RequiresDatabaseFact]
    public async Task ListPlanned_TaskWithSeveralBlocks_ComesOncePerBlockInTheWindow()
    {
        var seed = new Seed();
        var task = seed.AddTask(seed.Design, "Varios días", WeekStart.AddDays(1), hours: 2);
        var allDay = WeekStart.Date.AddDays(3);
        task.Plan(new TimeSlot(allDay, allDay.AddDays(1), true));
        task.Plan(new TimeSlot(WeekEnd.AddDays(1), WeekEnd.AddDays(1).AddHours(1), false)); // next week
        await seed.SaveAsync(factory);

        try
        {
            var found = await ReadAsync(seed.User.Id, UserTaskFilter.PlannedBetween(WeekStart, WeekEnd));

            Assert.All(found, t => Assert.Equal(task.Id, t.Id));
            Assert.Equal(
                new DateTime?[] { WeekStart.AddDays(1), allDay }.Order(),
                found.Select(t => t.PlannedStart).Order());

            var allDayRow = found.Single(t => t.PlannedStart == allDay);
            Assert.True(allDayRow.IsAllDay);
            Assert.Equal(allDayRow.PlanningId, task.Plannings.Single(p => p.Slot.IsAllDay).Id);
            Assert.False(found.Single(t => t.PlannedStart == WeekStart.AddDays(1)).IsAllDay);
        }
        finally
        {
            await seed.CleanUpAsync(factory);
        }
    }

    [RequiresDatabaseFact]
    public async Task ListUnplanned_ReturnsPendingTasksWithNothingPlannedFromSince()
    {
        // "Today" starts on Thursday at 00:00 in Montevideo.
        var today = WeekStart.AddDays(3);
        var seed = new Seed();
        var pending = seed.AddTask(seed.Design, "Pendiente");
        var blocked = seed.AddTask(seed.Generic, "Bloqueada", status: ProjectStatus.Blocked);
        var onlyPast = seed.AddTask(seed.Design, "Solo bloques pasados", WeekStart.AddHours(10), hours: 2);
        onlyPast.Plan(new TimeSlot(WeekStart.AddDays(1).AddHours(10), WeekStart.AddDays(1).AddHours(12), false));
        var endsAsTodayStarts = seed.AddTask(seed.Design, "Termina justo al empezar hoy", today.AddHours(-2), hours: 2);
        seed.AddTask(seed.Design, "Bloque hoy", today.AddHours(10), hours: 2);
        seed.AddTask(seed.Design, "Empezó ayer y termina hoy", today.AddHours(-1), hours: 2);
        seed.AddTask(seed.Design, "Bloque la semana que viene", WeekEnd.AddHours(10));
        var pastAndFuture = seed.AddTask(seed.Design, "Uno pasado y uno futuro", WeekStart.AddHours(10));
        pastAndFuture.Plan(new TimeSlot(WeekEnd.AddHours(10), WeekEnd.AddHours(11), false));
        seed.AddTask(seed.Design, "Terminada", status: ProjectStatus.Finished);
        seed.AddTask(seed.Design, "Descartada", status: ProjectStatus.Discarded);
        seed.AddTask(seed.ClosedProjectStage, "De proyecto terminado");
        seed.AddTask(seed.Foreign, "Ajena");
        await seed.SaveAsync(factory);

        try
        {
            var found = await ReadAsync(seed.User.Id, UserTaskFilter.UnplannedSince(today));

            Assert.Equal(
                new[] { pending.Id, blocked.Id, onlyPast.Id, endsAsTodayStarts.Id }.Order(),
                found.Select(t => t.Id).Order());
            Assert.All(found, t =>
            {
                Assert.Null(t.PlanningId);
                Assert.Null(t.PlannedStart);
            });
        }
        finally
        {
            await seed.CleanUpAsync(factory);
        }
    }

    [RequiresDatabaseFact]
    public async Task ListPending_ReturnsEveryPendingTaskOnceWhateverItsBlocks()
    {
        var seed = new Seed();
        var unplanned = seed.AddTask(seed.Design, "Sin bloques", estimatedHours: 2.5m);
        var planned = seed.AddTask(seed.Generic, "Con dos bloques", WeekStart.AddHours(10));
        planned.Plan(new TimeSlot(WeekEnd.AddHours(10), WeekEnd.AddHours(11), false));
        seed.AddTask(seed.Design, "Terminada", WeekStart.AddHours(10), status: ProjectStatus.Finished);
        seed.AddTask(seed.ClosedProjectStage, "De proyecto terminado");
        seed.AddTask(seed.Foreign, "Ajena");
        await seed.SaveAsync(factory);

        try
        {
            var found = await ReadAsync(seed.User.Id, UserTaskFilter.Pending);

            Assert.Equal(new[] { unplanned.Id, planned.Id }.Order(), found.Select(t => t.Id).Order());
            // The planning screen uses it to suggest the length of a block.
            Assert.Equal(2.5m, found.Single(t => t.Id == unplanned.Id).EstimatedHours);
            Assert.Null(found.Single(t => t.Id == planned.Id).EstimatedHours);
        }
        finally
        {
            await seed.CleanUpAsync(factory);
        }
    }

    private async Task<IReadOnlyList<UserTaskDto>> ReadAsync(Guid userId, UserTaskFilter filter)
    {
        using var scope = factory.Services.CreateScope();
        var reader = new UserTaskReader(scope.ServiceProvider.GetRequiredService<AppDbContext>());
        return await reader.ListAsync(userId, filter, CancellationToken.None);
    }

    /// <summary>
    /// Two users. The first has a project with a "Design" stage, a project without stages (only
    /// the generic stage) and a finished project; the second has one project of their own.
    /// </summary>
    private sealed class Seed
    {
        private readonly List<ProjectTask> _tasks = [];

        public User User { get; } = new($"sub-{Guid.NewGuid()}", "tasks-planning@example.com", "Db User");
        private User OtherUser { get; } = new($"sub-{Guid.NewGuid()}", "tasks-planning-other@example.com", "Other");
        private readonly Client _client;
        private readonly Client _foreignClient;
        private readonly Project _simpleProject;
        private readonly Project _closedProject;
        private readonly Project _foreignProject;

        public Seed()
        {
            _client = new Client(User.Id, "Luna Café", null, null);
            _client.AddContact("Ana", "ana@luna.com", "099123456");
            _foreignClient = new Client(OtherUser.Id, "Foreign", null, null);
            _foreignClient.AddContact("Bob", "bob@foreign.com", "099654321");

            Project = new Project(User.Id, _client.Id, "Website", null, null, null, true, null, ProjectStatus.InProgress);
            Project.AddStage(new StageName(User.Id, "Design"));
            _simpleProject = new Project(User.Id, _client.Id, "Logo", null, null, null, false, null);
            _closedProject = new Project(User.Id, _client.Id, "Old", null, null, null, false, null, ProjectStatus.Finished);
            _foreignProject = new Project(OtherUser.Id, _foreignClient.Id, "Nope", null, null, null, false, null);
        }

        public Project Project { get; }
        public Stage Design => Project.Stages.Single();
        public Stage Generic => _simpleProject.Stages.Single();
        public Stage ClosedProjectStage => _closedProject.Stages.Single();
        public Stage Foreign => _foreignProject.Stages.Single();

        public ProjectTask AddTask(
            Stage stage, string name, DateTime? start = null, double hours = 1,
            ProjectStatus status = ProjectStatus.Planning, decimal? estimatedHours = null)
        {
            var task = new ProjectTask(stage.Id, name, null, estimatedHours, null, false, null, status, TaskPriority.High);
            if (start is { } s)
            {
                task.Plan(new TimeSlot(s, s.AddHours(hours), false));
            }

            _tasks.Add(task);
            return task;
        }

        public async Task SaveAsync(KioskitosWebApplicationFactory factory)
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.AddRange(User, OtherUser);
            db.Clients.AddRange(_client, _foreignClient);
            db.Projects.AddRange(Project, _simpleProject, _closedProject, _foreignProject);
            db.Tasks.AddRange(_tasks);
            await db.SaveChangesAsync();
        }

        // Deleting the users cascades to clients, projects, stages and tasks.
        public async Task CleanUpAsync(KioskitosWebApplicationFactory factory)
        {
            using var scope = factory.Services.CreateScope();
            await scope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == User.Id || u.Id == OtherUser.Id).ExecuteDeleteAsync();
        }
    }
}
