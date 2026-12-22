using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class TaskPlanningServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid OtherUserId = Guid.NewGuid();
    private static readonly DateTimeOffset Start = new(2026, 12, 23, 13, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Day = new(2026, 12, 23, 0, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly DueDate = new(2027, 1, 15);

    private readonly InMemoryProjectRepository _projects = new();
    private readonly InMemoryProjectTaskRepository _tasks;

    public TaskPlanningServiceTests()
    {
        _tasks = new InMemoryProjectTaskRepository(_projects);
    }

    private TaskPlanningService CreateService() => new(_tasks, _projects);

    private Project SavedProject(Guid? userId = null)
    {
        var project = new Project(userId ?? UserId, Guid.NewGuid(), "Website", null, null, null,
            hasStages: false, dueDate: null);
        _projects.Saved.Add(project);
        return project;
    }

    private async Task<ProjectTask> SavedTask(Project project)
    {
        var task = new ProjectTask(
            project.Stages.Single().Id, "Wireframes", null, null, DueDate, false, null, ProjectStatus.InProgress);
        await _tasks.AddAsync(task, CancellationToken.None);
        await _tasks.SaveChangesAsync(CancellationToken.None);
        return task;
    }

    private Task<TaskPlanningResult> Plan(Project project, Guid taskId, PlanTaskCommand command) =>
        CreateService().PlanAsync(UserId, project.Id, taskId, command, CancellationToken.None);

    [Fact]
    public async Task Plan_TimedBlock_AddsItWithOneSaveAndReturnsIt()
    {
        var project = SavedProject();
        var task = await SavedTask(project);
        var saves = _tasks.SaveChangesCalls;

        var result = await Plan(project, task.Id, new PlanTaskCommand(Start, Start.AddHours(2), false));

        Assert.True(result.Succeeded);
        Assert.Equal(saves + 1, _tasks.SaveChangesCalls);
        var planning = Assert.Single(task.Plannings);
        Assert.Equal(new TaskPlanningDto(planning.Id, Start.UtcDateTime, Start.AddHours(2).UtcDateTime, false), result.Planning);
    }

    [Fact]
    public async Task Plan_TaskAlreadyPlanned_KeepsTheEarlierBlocks()
    {
        var project = SavedProject();
        var task = await SavedTask(project);
        await Plan(project, task.Id, new PlanTaskCommand(Start, Start.AddHours(2), false));

        var result = await Plan(project, task.Id, new PlanTaskCommand(Start.AddDays(1), Start.AddDays(1).AddHours(1), false));

        Assert.True(result.Succeeded);
        Assert.Equal(2, task.Plannings.Count);
    }

    [Fact]
    public async Task Plan_DoesNotChangeStatusNorDueDate()
    {
        var project = SavedProject();
        var task = await SavedTask(project);

        await Plan(project, task.Id, new PlanTaskCommand(Start, Start.AddHours(2), false));

        Assert.Equal(ProjectStatus.InProgress, task.Status);
        Assert.Equal(DueDate, task.DueDate);
    }

    [Fact]
    public async Task Plan_AllDayWithoutEnd_LastsOneDay()
    {
        var project = SavedProject();
        var task = await SavedTask(project);

        var result = await Plan(project, task.Id, new PlanTaskCommand(Day, null, true));

        Assert.True(result.Succeeded);
        Assert.True(result.Planning!.IsAllDay);
        Assert.Equal(Day.UtcDateTime, result.Planning.StartsAt);
        Assert.Equal(Day.AddDays(1).UtcDateTime, result.Planning.EndsAt);
    }

    [Fact]
    public async Task Plan_WithOffset_StoresUtc()
    {
        var project = SavedProject();
        var task = await SavedTask(project);
        var tenInMontevideo = new DateTimeOffset(2026, 12, 23, 10, 0, 0, TimeSpan.FromHours(-3));

        var result = await Plan(project, task.Id, new PlanTaskCommand(tenInMontevideo, tenInMontevideo.AddHours(2), false));

        Assert.Equal(new DateTime(2026, 12, 23, 13, 0, 0, DateTimeKind.Utc), result.Planning!.StartsAt);
        Assert.Equal(DateTimeKind.Utc, task.Plannings.Single().Slot.StartsAt.Kind);
    }

    public static TheoryData<DateTimeOffset, DateTimeOffset?, bool> InvalidSlots => new()
    {
        { Start, Start, false },                    // empty
        { Start, Start.AddHours(-1), false },       // ends before it starts
        { Start, null, false },                     // timed without end
        { Start, Start.AddDays(1), true },          // all-day with a time
        { Day, Day.AddHours(20), true },            // all-day ending with a time
    };

    [Theory]
    [MemberData(nameof(InvalidSlots))]
    public async Task Plan_WithInvalidSlot_ReturnsInvalidSlotWithoutSaving(
        DateTimeOffset startsAt, DateTimeOffset? endsAt, bool isAllDay)
    {
        var project = SavedProject();
        var task = await SavedTask(project);
        var saves = _tasks.SaveChangesCalls;

        var result = await Plan(project, task.Id, new PlanTaskCommand(startsAt, endsAt, isAllDay));

        Assert.Equal(TaskPlanningError.InvalidSlot, result.Error);
        Assert.Empty(task.Plannings);
        Assert.Equal(saves, _tasks.SaveChangesCalls);
    }

    [Fact]
    public async Task Plan_TaskOfAnotherUser_ReturnsTaskNotFound()
    {
        var foreignProject = SavedProject(OtherUserId);
        var foreignTask = await SavedTask(foreignProject);

        var result = await Plan(foreignProject, foreignTask.Id, new PlanTaskCommand(Start, Start.AddHours(1), false));

        Assert.Equal(TaskPlanningError.TaskNotFound, result.Error);
        Assert.Empty(foreignTask.Plannings);
    }

    [Fact]
    public async Task Plan_TaskOfAnotherProjectOfTheUser_ReturnsTaskNotFound()
    {
        var project = SavedProject();
        var otherProject = SavedProject();
        var task = await SavedTask(otherProject);

        var result = await Plan(project, task.Id, new PlanTaskCommand(Start, Start.AddHours(1), false));

        Assert.Equal(TaskPlanningError.TaskNotFound, result.Error);
        Assert.Empty(task.Plannings);
    }

    [Fact]
    public async Task Plan_UnknownTask_ReturnsTaskNotFound()
    {
        var project = SavedProject();

        var result = await Plan(project, Guid.NewGuid(), new PlanTaskCommand(Start, Start.AddHours(1), false));

        Assert.Equal(TaskPlanningError.TaskNotFound, result.Error);
    }

    private async Task<(Project Project, ProjectTask Task, TaskPlanning Moved, TaskPlanning Kept)> PlannedTwice()
    {
        var project = SavedProject();
        var task = await SavedTask(project);
        var moved = task.Plan(new TimeSlot(Start.UtcDateTime, Start.AddHours(2).UtcDateTime, false));
        var kept = task.Plan(new TimeSlot(Start.AddDays(1).UtcDateTime, Start.AddDays(1).AddHours(1).UtcDateTime, false));
        return (project, task, moved, kept);
    }

    private Task<TaskPlanningResult> Reschedule(Project project, Guid taskId, Guid planningId, PlanTaskCommand command) =>
        CreateService().RescheduleAsync(UserId, project.Id, taskId, planningId, command, CancellationToken.None);

    private Task<TaskPlanningResult> Remove(Project project, Guid taskId, Guid planningId) =>
        CreateService().RemoveAsync(UserId, project.Id, taskId, planningId, CancellationToken.None);

    [Fact]
    public async Task Reschedule_MovesOnlyThatBlockWithOneSaveAndReturnsIt()
    {
        var (project, task, moved, kept) = await PlannedTwice();
        var keptSlot = kept.Slot;
        var saves = _tasks.SaveChangesCalls;

        var result = await Reschedule(project, task.Id, moved.Id, new PlanTaskCommand(Day.AddDays(3), null, true));

        Assert.True(result.Succeeded);
        Assert.Equal(saves + 1, _tasks.SaveChangesCalls);
        Assert.Equal(
            new TaskPlanningDto(moved.Id, Day.AddDays(3).UtcDateTime, Day.AddDays(4).UtcDateTime, true),
            result.Planning);
        Assert.Equal(new TimeSlot(Day.AddDays(3).UtcDateTime, Day.AddDays(4).UtcDateTime, true), moved.Slot);
        Assert.Equal(keptSlot, kept.Slot);
        Assert.Equal(2, task.Plannings.Count);
    }

    [Fact]
    public async Task Reschedule_DoesNotChangeStatusNorDueDate()
    {
        var (project, task, moved, _) = await PlannedTwice();

        await Reschedule(project, task.Id, moved.Id, new PlanTaskCommand(Start.AddDays(5), Start.AddDays(5).AddHours(1), false));

        Assert.Equal(ProjectStatus.InProgress, task.Status);
        Assert.Equal(DueDate, task.DueDate);
    }

    [Fact]
    public async Task Reschedule_WithInvalidSlot_ReturnsInvalidSlotAndKeepsTheBlock()
    {
        var (project, task, moved, _) = await PlannedTwice();
        var before = moved.Slot;
        var saves = _tasks.SaveChangesCalls;

        var result = await Reschedule(project, task.Id, moved.Id, new PlanTaskCommand(Start, Start.AddHours(-1), false));

        Assert.Equal(TaskPlanningError.InvalidSlot, result.Error);
        Assert.Equal(before, moved.Slot);
        Assert.Equal(saves, _tasks.SaveChangesCalls);
    }

    [Fact]
    public async Task Reschedule_BlockOfAnotherTask_ReturnsPlanningNotFound()
    {
        var (project, task, _, _) = await PlannedTwice();
        var otherTask = await SavedTask(project);
        var otherBlock = otherTask.Plan(new TimeSlot(Start.UtcDateTime, Start.AddHours(1).UtcDateTime, false));
        var before = otherBlock.Slot;

        var result = await Reschedule(project, task.Id, otherBlock.Id, new PlanTaskCommand(Start.AddDays(2), Start.AddDays(2).AddHours(1), false));

        Assert.Equal(TaskPlanningError.PlanningNotFound, result.Error);
        Assert.Equal(before, otherBlock.Slot);
    }

    [Fact]
    public async Task Reschedule_TaskOfAnotherUser_ReturnsTaskNotFound()
    {
        var foreignProject = SavedProject(OtherUserId);
        var foreignTask = await SavedTask(foreignProject);
        var block = foreignTask.Plan(new TimeSlot(Start.UtcDateTime, Start.AddHours(1).UtcDateTime, false));
        var before = block.Slot;

        var result = await Reschedule(foreignProject, foreignTask.Id, block.Id, new PlanTaskCommand(Start.AddDays(2), Start.AddDays(2).AddHours(1), false));

        Assert.Equal(TaskPlanningError.TaskNotFound, result.Error);
        Assert.Equal(before, block.Slot);
    }

    [Fact]
    public async Task Remove_RemovesOnlyThatBlockWithOneSave()
    {
        var (project, task, removed, kept) = await PlannedTwice();
        var saves = _tasks.SaveChangesCalls;

        var result = await Remove(project, task.Id, removed.Id);

        Assert.True(result.Succeeded);
        Assert.Null(result.Planning);
        Assert.Equal(saves + 1, _tasks.SaveChangesCalls);
        Assert.Same(kept, Assert.Single(task.Plannings));
    }

    [Fact]
    public async Task Remove_UnknownBlock_ReturnsPlanningNotFoundAndKeepsTheBlocks()
    {
        var (project, task, _, _) = await PlannedTwice();
        var saves = _tasks.SaveChangesCalls;

        var result = await Remove(project, task.Id, Guid.NewGuid());

        Assert.Equal(TaskPlanningError.PlanningNotFound, result.Error);
        Assert.Equal(2, task.Plannings.Count);
        Assert.Equal(saves, _tasks.SaveChangesCalls);
    }

    [Fact]
    public async Task Remove_TaskOfAnotherUser_ReturnsTaskNotFoundAndKeepsTheBlock()
    {
        var foreignProject = SavedProject(OtherUserId);
        var foreignTask = await SavedTask(foreignProject);
        var block = foreignTask.Plan(new TimeSlot(Start.UtcDateTime, Start.AddHours(1).UtcDateTime, false));

        var result = await Remove(foreignProject, foreignTask.Id, block.Id);

        Assert.Equal(TaskPlanningError.TaskNotFound, result.Error);
        Assert.Single(foreignTask.Plannings);
    }

    [Fact]
    public async Task Remove_WhenTheBlockWasJustRemoved_ReturnsPlanningNotFound()
    {
        var (project, task, removed, _) = await PlannedTwice();
        _tasks.FailNextSaveWithNameConflict = true;

        var result = await Remove(project, task.Id, removed.Id);

        Assert.Equal(TaskPlanningError.PlanningNotFound, result.Error);
    }

    [Fact]
    public async Task Plan_WhenTheTaskWasJustDeleted_ReturnsTaskNotFound()
    {
        var project = SavedProject();
        var task = await SavedTask(project);
        _tasks.FailNextSaveWithNameConflict = true;

        var result = await Plan(project, task.Id, new PlanTaskCommand(Start, Start.AddHours(1), false));

        Assert.Equal(TaskPlanningError.TaskNotFound, result.Error);
    }
}
