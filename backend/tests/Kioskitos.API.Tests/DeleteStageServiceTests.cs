using Kioskitos.Application.Projects;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class DeleteStageServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid OtherUserId = Guid.NewGuid();
    private static readonly Guid ClientId = Guid.NewGuid();

    private readonly InMemoryProjectRepository _projects = new();

    private DeleteStageService CreateService() => new(_projects);

    private Project SavedProject(bool hasStages = true, Guid? userId = null)
    {
        var project = new Project(userId ?? UserId, ClientId, "Website", null, null, null, hasStages, null);
        _projects.Saved.Add(project);
        return project;
    }

    [Fact]
    public async Task Delete_RemovesStageRenumbersTheRestAndSavesOnce()
    {
        var project = SavedProject();
        var design = project.AddStage(new StageName(UserId, "Design"));
        var development = project.AddStage(new StageName(UserId, "Development"));
        var testing = project.AddStage(new StageName(UserId, "Testing"));

        var result = await CreateService().DeleteAsync(UserId, project.Id, development.Id, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Null(result.Error);
        Assert.Equal(1, _projects.SaveChangesCalls);
        Assert.Equal([design.Id, testing.Id], project.Stages.OrderBy(s => s.Position).Select(s => s.Id));
        Assert.Equal(1, testing.Position);
    }

    [Fact]
    public async Task Delete_WhenAnotherRequestDeletedTheStageFirst_ReturnsStageNotFound()
    {
        var project = SavedProject();
        var design = project.AddStage(new StageName(UserId, "Design"));
        _projects.FailNextSaveWithConcurrencyConflict = true;
        // The fake shares one instance between loads, so on the retry the stage is already gone,
        // as when another request deleted it before our save.
        var loads = 0;
        _projects.LoadForUpdate = () =>
        {
            loads++;
            return project;
        };

        var result = await CreateService().DeleteAsync(UserId, project.Id, design.Id, CancellationToken.None);

        Assert.Equal(DeleteStageError.StageNotFound, result.Error);
        Assert.Equal(2, loads);
        Assert.Equal(1, _projects.SaveChangesCalls); // only the failed attempt
    }

    [Fact]
    public async Task Delete_LastNamedStage_Succeeds()
    {
        var project = SavedProject();
        var design = project.AddStage(new StageName(UserId, "Design"));

        var result = await CreateService().DeleteAsync(UserId, project.Id, design.Id, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Empty(project.Stages);
    }

    [Fact]
    public async Task Delete_UnknownProject_ReturnsProjectNotFound()
    {
        var result = await CreateService().DeleteAsync(UserId, Guid.NewGuid(), Guid.NewGuid(), CancellationToken.None);

        Assert.Equal(DeleteStageError.ProjectNotFound, result.Error);
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    [Fact]
    public async Task Delete_StageOfProjectOfAnotherUser_ReturnsProjectNotFoundAndKeepsIt()
    {
        var project = SavedProject(userId: OtherUserId);
        var stage = project.AddStage(new StageName(OtherUserId, "Design"));

        var result = await CreateService().DeleteAsync(UserId, project.Id, stage.Id, CancellationToken.None);

        Assert.Equal(DeleteStageError.ProjectNotFound, result.Error);
        Assert.Same(stage, Assert.Single(project.Stages));
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    [Fact]
    public async Task Delete_StageOfAnotherProject_ReturnsStageNotFound()
    {
        var project = SavedProject();
        project.AddStage(new StageName(UserId, "Design"));
        var other = SavedProject();
        var otherStage = other.AddStage(new StageName(UserId, "Testing"));

        var result = await CreateService().DeleteAsync(UserId, project.Id, otherStage.Id, CancellationToken.None);

        Assert.Equal(DeleteStageError.StageNotFound, result.Error);
        Assert.Same(otherStage, Assert.Single(other.Stages));
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    [Fact]
    public async Task Delete_GenericStage_ReturnsGenericStageAndKeepsIt()
    {
        var project = SavedProject(hasStages: false);
        var generic = Assert.Single(project.Stages);

        var result = await CreateService().DeleteAsync(UserId, project.Id, generic.Id, CancellationToken.None);

        Assert.Equal(DeleteStageError.GenericStage, result.Error);
        Assert.Same(generic, Assert.Single(project.Stages));
        Assert.Equal(0, _projects.SaveChangesCalls);
    }
}
