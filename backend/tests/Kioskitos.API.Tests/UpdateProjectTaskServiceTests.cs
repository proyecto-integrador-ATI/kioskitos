using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class UpdateProjectTaskServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid OtherUserId = Guid.NewGuid();

    private readonly InMemoryProjectRepository _projects = new();
    private readonly InMemoryProjectTaskRepository _tasks;

    public UpdateProjectTaskServiceTests()
    {
        _tasks = new InMemoryProjectTaskRepository(_projects);
    }

    private UpdateProjectTaskService CreateService(InMemoryTagRepository? tags = null) =>
        new(_tasks, _projects, tags ?? new InMemoryTagRepository());

    private Project SavedProject(Guid? userId = null, params string[] stageNames)
    {
        var owner = userId ?? UserId;
        var project = new Project(owner, Guid.NewGuid(), "Website", null, null, null,
            hasStages: stageNames.Length > 0, dueDate: null);

        foreach (var name in stageNames)
        {
            project.AddStage(new StageName(owner, name));
        }

        _projects.Saved.Add(project);
        return project;
    }

    private async Task<ProjectTask> SavedTask(Stage stage, params Tag[] tags)
    {
        var task = new ProjectTask(stage.Id, "Wireframes", "Home", 4, null, false, null);
        foreach (var tag in tags)
        {
            task.AddTag(tag);
        }

        await _tasks.AddAsync(task, CancellationToken.None);
        await _tasks.SaveChangesAsync(CancellationToken.None);
        return task;
    }

    private static UpdateProjectTaskCommand Command(
        Guid? stageId = null,
        string name = "Landing",
        ProjectStatus status = ProjectStatus.InProgress,
        decimal? estimatedHours = 6,
        string[]? tags = null,
        TaskPriority priority = TaskPriority.High) =>
        new(stageId, name, "New description", status, priority, estimatedHours,
            new DateOnly(2027, 5, 1), HasDeliverable: true, "New comments", tags ?? []);

    [Fact]
    public async Task Update_InProjectWithoutStages_ReplacesDataAndKeepsGenericStage()
    {
        var project = SavedProject();
        var task = await SavedTask(project.Stages.Single());
        var saves = _tasks.SaveChangesCalls;

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, task.Id, Command(), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(saves + 1, _tasks.SaveChangesCalls);
        Assert.Equal(project.Stages.Single().Id, task.StageId);
        Assert.Equal("Landing", task.Name);
        Assert.Equal(ProjectStatus.InProgress, task.Status);
        Assert.Equal(TaskPriority.High, task.Priority);
        Assert.Equal(6, task.EstimatedHours);
        Assert.Equal(0, task.LoggedHours);
        Assert.Null(result.Task!.StageId);
        Assert.Equal(TaskPriority.High, result.Task.Priority);
        Assert.Equal("New comments", result.Task.Comments);
    }

    [Fact]
    public async Task Update_WithUndefinedPriority_ReturnsInvalidDataAndKeepsTask()
    {
        var project = SavedProject();
        var task = await SavedTask(project.Stages.Single());
        var saves = _tasks.SaveChangesCalls;

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, task.Id, Command(priority: (TaskPriority)42), CancellationToken.None);

        Assert.Equal(UpdateProjectTaskError.InvalidData, result.Error);
        Assert.Equal(saves, _tasks.SaveChangesCalls);
        Assert.Equal(TaskPriority.Medium, task.Priority);
    }

    [Fact]
    public async Task Update_MovesTaskToAnotherStageOfTheSameProject()
    {
        var project = SavedProject(stageNames: ["Design", "Development"]);
        var design = project.Stages.Single(s => s.StageName!.Name == "Design");
        var development = project.Stages.Single(s => s.StageName!.Name == "Development");
        var task = await SavedTask(design);

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, task.Id, Command(development.Id), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(development.Id, task.StageId);
        Assert.Equal(development.Id, result.Task!.StageId);
    }

    [Fact]
    public async Task Update_ToStageOfAnotherProject_ReturnsInvalidStageWithoutSaving()
    {
        var project = SavedProject(stageNames: ["Design"]);
        var otherProject = SavedProject(stageNames: ["Design"]);
        var task = await SavedTask(project.Stages.Single());
        var saves = _tasks.SaveChangesCalls;

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, task.Id, Command(otherProject.Stages.Single().Id), CancellationToken.None);

        Assert.Equal(UpdateProjectTaskError.InvalidStage, result.Error);
        Assert.Equal(saves, _tasks.SaveChangesCalls);
        Assert.Equal(project.Stages.Single().Id, task.StageId);
        Assert.Equal("Wireframes", task.Name);
    }

    [Fact]
    public async Task Update_InProjectWithStagesWithoutStage_ReturnsInvalidStage()
    {
        var project = SavedProject(stageNames: ["Design"]);
        var task = await SavedTask(project.Stages.Single());

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, task.Id, Command(), CancellationToken.None);

        Assert.Equal(UpdateProjectTaskError.InvalidStage, result.Error);
    }

    [Fact]
    public async Task Update_TaskOfAnotherUser_ReturnsTaskNotFound()
    {
        var project = SavedProject(OtherUserId);
        var task = await SavedTask(project.Stages.Single());

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, task.Id, Command(), CancellationToken.None);

        Assert.Equal(UpdateProjectTaskError.TaskNotFound, result.Error);
        Assert.Equal("Wireframes", task.Name);
    }

    [Fact]
    public async Task Update_TaskOfAnotherProjectOfTheUser_ReturnsTaskNotFound()
    {
        var project = SavedProject();
        var otherProject = SavedProject();
        var task = await SavedTask(otherProject.Stages.Single());

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, task.Id, Command(), CancellationToken.None);

        Assert.Equal(UpdateProjectTaskError.TaskNotFound, result.Error);
    }

    [Theory]
    [InlineData("   ", 4)]
    [InlineData("Landing", -1)]
    [InlineData("Landing", 10000)]
    public async Task Update_WithInvalidData_ReturnsInvalidDataWithoutSaving(string name, int hours)
    {
        var project = SavedProject();
        var task = await SavedTask(project.Stages.Single());
        var saves = _tasks.SaveChangesCalls;

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, task.Id, Command(name: name, estimatedHours: hours), CancellationToken.None);

        Assert.Equal(UpdateProjectTaskError.InvalidData, result.Error);
        Assert.Equal(saves, _tasks.SaveChangesCalls);
        Assert.Equal("Wireframes", task.Name);
    }

    [Fact]
    public async Task Update_SyncsTagsReusingExistingOnesAndCreatingNewOnes()
    {
        var project = SavedProject();
        var web = new Tag(UserId, "Web");
        var urgent = new Tag(UserId, "Urgent");
        var print = new Tag(UserId, "Print");
        var tags = new InMemoryTagRepository(web, urgent, print);
        var task = await SavedTask(project.Stages.Single(), web, urgent);

        var result = await CreateService(tags).UpdateAsync(
            UserId, project.Id, task.Id, Command(tags: ["web", "print", "Logo"]), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal("Logo", Assert.Single(tags.Added).Name);
        Assert.Equal(["Logo", "Print", "Web"], result.Task!.Tags.Select(t => t.Name));
        Assert.DoesNotContain(task.Tags, tt => tt.TagId == urgent.Id);
    }

    [Fact]
    public async Task Update_WhenAnotherRequestSavedTheSameNewTag_RetriesOnce()
    {
        var project = SavedProject();
        var task = await SavedTask(project.Stages.Single());
        var saves = _tasks.SaveChangesCalls;
        _tasks.FailNextSaveWithNameConflict = true;

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, task.Id, Command(tags: ["Web"]), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(saves + 2, _tasks.SaveChangesCalls);
        Assert.Equal("Web", Assert.Single(result.Task!.Tags).Name);
    }

    [Fact]
    public async Task ChangeStatus_ChangesOnlyTheStatus()
    {
        var project = SavedProject(stageNames: ["Design"]);
        var task = await SavedTask(project.Stages.Single());

        var result = await CreateService().ChangeStatusAsync(
            UserId, project.Id, task.Id, ProjectStatus.Finished, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(ProjectStatus.Finished, task.Status);
        Assert.Equal("Wireframes", task.Name);
        Assert.Equal(project.Stages.Single().Id, result.Task!.StageId);
    }

    [Fact]
    public async Task ChangeStatus_WithUnknownStatus_ReturnsInvalidData()
    {
        var project = SavedProject();
        var task = await SavedTask(project.Stages.Single());

        var result = await CreateService().ChangeStatusAsync(
            UserId, project.Id, task.Id, (ProjectStatus)99, CancellationToken.None);

        Assert.Equal(UpdateProjectTaskError.InvalidData, result.Error);
        Assert.Equal(ProjectStatus.Planning, task.Status);
    }

    [Fact]
    public async Task ChangeStatus_TaskOfAnotherUser_ReturnsTaskNotFound()
    {
        var project = SavedProject(OtherUserId);
        var task = await SavedTask(project.Stages.Single());

        var result = await CreateService().ChangeStatusAsync(
            UserId, project.Id, task.Id, ProjectStatus.Finished, CancellationToken.None);

        Assert.Equal(UpdateProjectTaskError.TaskNotFound, result.Error);
        Assert.Equal(ProjectStatus.Planning, task.Status);
    }
}
