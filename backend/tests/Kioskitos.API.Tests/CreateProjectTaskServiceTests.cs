using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class CreateProjectTaskServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid OtherUserId = Guid.NewGuid();
    private static readonly Guid ClientId = Guid.NewGuid();

    private readonly InMemoryProjectTaskRepository _tasks = new();
    private readonly InMemoryProjectRepository _projects = new();

    private CreateProjectTaskService CreateService(InMemoryTagRepository? tags = null) =>
        new(_tasks, _projects, tags ?? new InMemoryTagRepository());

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

    private static CreateProjectTaskCommand Command(
        Guid projectId,
        Guid? stageId = null,
        string name = "Wireframes",
        decimal? estimatedHours = 4,
        string[]? tags = null,
        TaskPriority? priority = null) =>
        new(projectId, stageId, name, "Home and contact", null, priority, estimatedHours,
            new DateOnly(2027, 3, 1), HasDeliverable: true, "Ask for the logo", tags ?? []);

    [Fact]
    public async Task Create_InProjectWithoutStages_UsesGenericStageAndHidesIt()
    {
        var project = SavedProject();
        var genericStage = Assert.Single(project.Stages);

        var result = await CreateService().CreateAsync(UserId, Command(project.Id), CancellationToken.None);

        Assert.True(result.Succeeded);
        var saved = Assert.Single(_tasks.Saved);
        Assert.Equal(genericStage.Id, saved.StageId);
        Assert.Equal(1, _tasks.SaveChangesCalls);

        var dto = result.Task!;
        Assert.Equal(project.Id, dto.ProjectId);
        Assert.Null(dto.StageId);
        Assert.Equal("Wireframes", dto.Name);
        Assert.Equal(ProjectStatus.Planning, dto.Status);
        Assert.Equal(TaskPriority.Medium, dto.Priority);
        Assert.Equal(4, dto.EstimatedHours);
        Assert.Equal(0, dto.LoggedHours);
        Assert.True(dto.HasDeliverable);
    }

    [Fact]
    public async Task Create_WithPriority_SavesIt()
    {
        var project = SavedProject();

        var result = await CreateService().CreateAsync(
            UserId, Command(project.Id, priority: TaskPriority.High), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(TaskPriority.High, Assert.Single(_tasks.Saved).Priority);
        Assert.Equal(TaskPriority.High, result.Task!.Priority);
    }

    [Fact]
    public async Task Create_WithUndefinedPriority_ReturnsInvalidDataWithoutSaving()
    {
        var project = SavedProject();

        var result = await CreateService().CreateAsync(
            UserId, Command(project.Id, priority: (TaskPriority)42), CancellationToken.None);

        Assert.Equal(CreateProjectTaskError.InvalidData, result.Error);
        Assert.Empty(_tasks.Saved);
        Assert.Equal(0, _tasks.SaveChangesCalls);
    }

    [Fact]
    public async Task Create_InProjectWithStages_UsesTheChosenStage()
    {
        var project = SavedProject(stageNames: ["Design", "Development"]);
        var development = project.Stages.Single(s => s.StageName!.Name == "Development");

        var result = await CreateService().CreateAsync(
            UserId, Command(project.Id, development.Id), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(development.Id, Assert.Single(_tasks.Saved).StageId);
        Assert.Equal(development.Id, result.Task!.StageId);
    }

    [Fact]
    public async Task Create_InProjectWithStagesWithoutChoosingOne_ReturnsInvalidStage()
    {
        var project = SavedProject(stageNames: ["Design"]);

        var result = await CreateService().CreateAsync(UserId, Command(project.Id), CancellationToken.None);

        Assert.Equal(CreateProjectTaskError.InvalidStage, result.Error);
        Assert.Empty(_tasks.Saved);
    }

    [Fact]
    public async Task Create_WithStageOfAnotherProject_ReturnsInvalidStage()
    {
        var project = SavedProject(stageNames: ["Design"]);
        var otherProject = SavedProject(stageNames: ["Design"]);

        var result = await CreateService().CreateAsync(
            UserId, Command(project.Id, otherProject.Stages.Single().Id), CancellationToken.None);

        Assert.Equal(CreateProjectTaskError.InvalidStage, result.Error);
        Assert.Empty(_tasks.Saved);
    }

    [Fact]
    public async Task Create_InProjectWithoutStagesGivenAStage_ReturnsInvalidStage()
    {
        var project = SavedProject();

        var result = await CreateService().CreateAsync(
            UserId, Command(project.Id, project.Stages.Single().Id), CancellationToken.None);

        Assert.Equal(CreateProjectTaskError.InvalidStage, result.Error);
    }

    [Fact]
    public async Task Create_InProjectOfAnotherUser_ReturnsProjectNotFound()
    {
        var project = SavedProject(OtherUserId);

        var result = await CreateService().CreateAsync(UserId, Command(project.Id), CancellationToken.None);

        Assert.Equal(CreateProjectTaskError.ProjectNotFound, result.Error);
        Assert.Empty(_tasks.Saved);
    }

    [Theory]
    [InlineData("   ", 4)]
    [InlineData("Wireframes", -1)]
    [InlineData("Wireframes", 10000)]
    public async Task Create_WithInvalidData_ReturnsInvalidDataWithoutSaving(string name, int hours)
    {
        var project = SavedProject();

        var result = await CreateService().CreateAsync(
            UserId, Command(project.Id, name: name, estimatedHours: hours), CancellationToken.None);

        Assert.Equal(CreateProjectTaskError.InvalidData, result.Error);
        Assert.Equal(0, _tasks.SaveChangesCalls);
    }

    [Fact]
    public async Task Create_ReusesExistingTagsIgnoringCaseAndCreatesNewOnes()
    {
        var project = SavedProject();
        var existing = new Tag(UserId, "Web");
        var tags = new InMemoryTagRepository(existing);

        var result = await CreateService(tags).CreateAsync(
            UserId, Command(project.Id, tags: ["web", "Urgent", "URGENT"]), CancellationToken.None);

        Assert.True(result.Succeeded);
        var created = Assert.Single(tags.Added);
        Assert.Equal("Urgent", created.Name);
        Assert.Equal(["Urgent", "Web"], result.Task!.Tags.Select(t => t.Name));
        Assert.Contains(result.Task.Tags, t => t.Id == existing.Id);
    }

    [Fact]
    public async Task Create_WhenAnotherRequestSavedTheSameNewTag_RetriesOnce()
    {
        var project = SavedProject();
        _tasks.FailNextSaveWithNameConflict = true;

        var result = await CreateService().CreateAsync(
            UserId, Command(project.Id, tags: ["Web"]), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Single(_tasks.Saved);
        Assert.Equal(2, _tasks.SaveChangesCalls);
    }
}