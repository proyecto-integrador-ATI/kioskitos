using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class ProjectTaskQueryServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid OtherUserId = Guid.NewGuid();
    private static readonly Guid ClientId = Guid.NewGuid();

    private readonly InMemoryProjectRepository _projects = new();
    private readonly InMemoryProjectTaskRepository _tasks;
    private readonly ProjectTaskQueryService _service;

    public ProjectTaskQueryServiceTests()
    {
        _tasks = new InMemoryProjectTaskRepository(_projects);
        _service = new ProjectTaskQueryService(_tasks, _projects);
    }

    private Project SavedProject(Guid? userId = null, params string[] stageNames)
    {
        var owner = userId ?? UserId;
        var project = new Project(owner, ClientId, "Website", null, null, null,
            hasStages: stageNames.Length > 0, dueDate: null);

        foreach (var name in stageNames)
        {
            project.AddStage(new StageName(owner, name));
        }

        _projects.Saved.Add(project);
        return project;
    }

    private async Task<ProjectTask> SavedTaskAsync(
        Stage stage, string name, DateOnly? dueDate = null, ProjectStatus status = ProjectStatus.Planning)
    {
        var task = new ProjectTask(stage.Id, name, "Details", 2, dueDate, false, "Notes", status);
        await _tasks.AddAsync(task, CancellationToken.None);
        await _tasks.SaveChangesAsync(CancellationToken.None);
        await Task.Delay(5); // CreatedAt must differ for the ordering to be observable.
        return task;
    }

    [Fact]
    public async Task ListByProject_SortsByDueDateThenByCreationDate()
    {
        var project = SavedProject();
        var stage = project.Stages.Single();
        await SavedTaskAsync(stage, "No date, older");
        await SavedTaskAsync(stage, "Later", new DateOnly(2027, 5, 1));
        await SavedTaskAsync(stage, "No date, newer");
        await SavedTaskAsync(stage, "Sooner", new DateOnly(2027, 3, 1));

        var list = await _service.ListByProjectAsync(UserId, project.Id, null, CancellationToken.None);

        Assert.NotNull(list);
        Assert.Equal(["Sooner", "Later", "No date, older", "No date, newer"], list.Select(t => t.Name));
    }

    [Fact]
    public async Task ListByProject_WithoutStages_HidesTheGenericStage()
    {
        var project = SavedProject();
        await SavedTaskAsync(project.Stages.Single(), "Wireframes");

        var list = await _service.ListByProjectAsync(UserId, project.Id, null, CancellationToken.None);

        Assert.Null(Assert.Single(list!).StageId);
    }

    [Fact]
    public async Task ListByProject_WithStages_ReturnsTasksOfEveryStageWithTheirStage()
    {
        var project = SavedProject(stageNames: ["Design", "Development"]);
        var design = project.Stages.Single(s => s.StageName!.Name == "Design");
        var development = project.Stages.Single(s => s.StageName!.Name == "Development");
        await SavedTaskAsync(design, "Wireframes");
        await SavedTaskAsync(development, "Landing");

        var list = await _service.ListByProjectAsync(UserId, project.Id, null, CancellationToken.None);

        Assert.Equal([design.Id, development.Id], list!.Select(t => t.StageId));
    }

    [Fact]
    public async Task ListByProject_WithStatus_ReturnsOnlyThatStatus()
    {
        var project = SavedProject();
        var stage = project.Stages.Single();
        await SavedTaskAsync(stage, "Wireframes", status: ProjectStatus.InProgress);
        await SavedTaskAsync(stage, "Landing");

        var list = await _service.ListByProjectAsync(
            UserId, project.Id, ProjectStatus.InProgress, CancellationToken.None);

        Assert.Equal(["Wireframes"], list!.Select(t => t.Name));
    }

    [Fact]
    public async Task ListByProject_OfAnotherUser_ReturnsNull()
    {
        var project = SavedProject(OtherUserId);
        await SavedTaskAsync(project.Stages.Single(), "Wireframes");

        Assert.Null(await _service.ListByProjectAsync(UserId, project.Id, null, CancellationToken.None));
    }

    [Fact]
    public async Task ListByProject_WithoutTasks_ReturnsEmptyList()
    {
        var project = SavedProject();

        var list = await _service.ListByProjectAsync(UserId, project.Id, null, CancellationToken.None);

        Assert.NotNull(list);
        Assert.Empty(list);
    }

    [Fact]
    public async Task ListByStage_ReturnsOnlyThatStagesTasks()
    {
        var project = SavedProject(stageNames: ["Design", "Development"]);
        var design = project.Stages.Single(s => s.StageName!.Name == "Design");
        var development = project.Stages.Single(s => s.StageName!.Name == "Development");
        await SavedTaskAsync(design, "Wireframes");
        await SavedTaskAsync(development, "Landing");

        var list = await _service.ListByStageAsync(
            UserId, project.Id, design.Id, null, CancellationToken.None);

        Assert.Equal(["Wireframes"], list!.Select(t => t.Name));
    }

    [Fact]
    public async Task ListByStage_OfTheGenericStage_ReturnsNull()
    {
        var project = SavedProject();

        Assert.Null(await _service.ListByStageAsync(
            UserId, project.Id, project.Stages.Single().Id, null, CancellationToken.None));
    }

    [Fact]
    public async Task ListByStage_OfAnotherProject_ReturnsNull()
    {
        var project = SavedProject(stageNames: ["Design"]);
        var otherProject = SavedProject(stageNames: ["Design"]);

        Assert.Null(await _service.ListByStageAsync(
            UserId, project.Id, otherProject.Stages.Single().Id, null, CancellationToken.None));
    }

    [Fact]
    public async Task GetById_ReturnsDetailWithTextsAndSortedTags()
    {
        var project = SavedProject(stageNames: ["Design"]);
        var stage = project.Stages.Single();
        var task = await SavedTaskAsync(stage, "Wireframes", new DateOnly(2027, 3, 1));
        task.AddTag(new Tag(UserId, "web"));
        task.AddTag(new Tag(UserId, "Branding"));

        var dto = await _service.GetByIdAsync(UserId, project.Id, task.Id, CancellationToken.None);

        Assert.NotNull(dto);
        Assert.Equal(project.Id, dto.ProjectId);
        Assert.Equal(stage.Id, dto.StageId);
        Assert.Equal("Details", dto.Description);
        Assert.Equal("Notes", dto.Comments);
        Assert.Equal(["Branding", "web"], dto.Tags.Select(t => t.Name));
    }

    [Fact]
    public async Task GetById_ReturnsPastAndUpcomingBlocksSortedByStart()
    {
        var project = SavedProject();
        var task = await SavedTaskAsync(project.Stages.Single(), "Wireframes");
        var monday = new DateTime(2026, 12, 21, 13, 0, 0, DateTimeKind.Utc);
        var later = task.Plan(new TimeSlot(monday.AddDays(7), monday.AddDays(7).AddHours(2), false));
        var allDay = task.Plan(new TimeSlot(monday.Date.AddDays(2), monday.Date.AddDays(3), true));
        var earlier = task.Plan(new TimeSlot(monday, monday.AddHours(1), false));

        var dto = await _service.GetByIdAsync(UserId, project.Id, task.Id, CancellationToken.None);

        Assert.NotNull(dto);
        Assert.Equal([earlier.Id, allDay.Id, later.Id], dto.Plannings.Select(p => p.Id));
        Assert.Equal(
            new TaskPlanningDto(allDay.Id, monday.Date.AddDays(2), monday.Date.AddDays(3), true),
            dto.Plannings[1]);
    }

    [Fact]
    public async Task GetById_NeverPlanned_HasNoBlocks()
    {
        var project = SavedProject();
        var task = await SavedTaskAsync(project.Stages.Single(), "Wireframes");

        var dto = await _service.GetByIdAsync(UserId, project.Id, task.Id, CancellationToken.None);

        Assert.NotNull(dto);
        Assert.Empty(dto.Plannings);
    }

    [Fact]
    public async Task GetById_OfAnotherUser_ReturnsNull()
    {
        var project = SavedProject(OtherUserId);
        var task = await SavedTaskAsync(project.Stages.Single(), "Wireframes");

        Assert.Null(await _service.GetByIdAsync(UserId, project.Id, task.Id, CancellationToken.None));
    }

    [Fact]
    public async Task GetById_ThroughAnotherProjectOfTheUser_ReturnsNull()
    {
        var project = SavedProject();
        var otherProject = SavedProject();
        var task = await SavedTaskAsync(otherProject.Stages.Single(), "Wireframes");

        Assert.Null(await _service.GetByIdAsync(UserId, project.Id, task.Id, CancellationToken.None));
    }
}
