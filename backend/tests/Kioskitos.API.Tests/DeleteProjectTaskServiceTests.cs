using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class DeleteProjectTaskServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid OtherUserId = Guid.NewGuid();

    private readonly InMemoryProjectRepository _projects = new();
    private readonly InMemoryProjectTaskRepository _tasks;

    public DeleteProjectTaskServiceTests()
    {
        _tasks = new InMemoryProjectTaskRepository(_projects);
    }

    private DeleteProjectTaskService CreateService() => new(_tasks, _projects);

    private Project SavedProject(Guid? userId = null)
    {
        var project = new Project(userId ?? UserId, Guid.NewGuid(), "Website", null, null, null,
            hasStages: false, dueDate: null);
        _projects.Saved.Add(project);
        return project;
    }

    private async Task<ProjectTask> SavedTask(Project project)
    {
        var task = new ProjectTask(project.Stages.Single().Id, "Wireframes", null, null, null, false, null);
        await _tasks.AddAsync(task, CancellationToken.None);
        await _tasks.SaveChangesAsync(CancellationToken.None);
        return task;
    }

    [Fact]
    public async Task Delete_OwnTask_RemovesItWithOneSave()
    {
        var project = SavedProject();
        var task = await SavedTask(project);
        var other = await SavedTask(project);
        var saves = _tasks.SaveChangesCalls;

        var result = await CreateService().DeleteAsync(UserId, project.Id, task.Id, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(saves + 1, _tasks.SaveChangesCalls);
        Assert.Equal([other], _tasks.Saved);
    }

    [Fact]
    public async Task Delete_TaskOfAnotherUser_ReturnsTaskNotFoundAndKeepsIt()
    {
        var project = SavedProject(OtherUserId);
        var task = await SavedTask(project);
        var saves = _tasks.SaveChangesCalls;

        var result = await CreateService().DeleteAsync(UserId, project.Id, task.Id, CancellationToken.None);

        Assert.Equal(DeleteProjectTaskError.TaskNotFound, result.Error);
        Assert.Equal(saves, _tasks.SaveChangesCalls);
        Assert.Contains(task, _tasks.Saved);
    }

    [Fact]
    public async Task Delete_TaskOfAnotherProject_ReturnsTaskNotFoundAndKeepsIt()
    {
        var project = SavedProject();
        var otherProject = SavedProject();
        var task = await SavedTask(otherProject);

        var result = await CreateService().DeleteAsync(UserId, project.Id, task.Id, CancellationToken.None);

        Assert.Equal(DeleteProjectTaskError.TaskNotFound, result.Error);
        Assert.Contains(task, _tasks.Saved);
    }

    [Fact]
    public async Task Delete_UnknownTask_ReturnsTaskNotFound()
    {
        var project = SavedProject();

        var result = await CreateService().DeleteAsync(UserId, project.Id, Guid.NewGuid(), CancellationToken.None);

        Assert.Equal(DeleteProjectTaskError.TaskNotFound, result.Error);
    }
}
