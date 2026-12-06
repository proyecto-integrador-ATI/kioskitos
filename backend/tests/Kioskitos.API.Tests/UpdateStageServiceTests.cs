using Kioskitos.Application.Projects;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class UpdateStageServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid OtherUserId = Guid.NewGuid();
    private static readonly Guid ClientId = Guid.NewGuid();

    private readonly InMemoryProjectRepository _projects = new();

    private UpdateStageService CreateService(InMemoryStageNameRepository? stageNames = null) =>
        new(_projects, stageNames ?? new InMemoryStageNameRepository());

    private Project SavedProject(bool hasStages = true, Guid? userId = null)
    {
        var project = new Project(userId ?? UserId, ClientId, "Website", null, null, null, hasStages, null);
        _projects.Saved.Add(project);
        return project;
    }

    private static UpdateStageCommand Command(
        Guid projectId,
        Guid stageId,
        string stageName = "Design",
        string? description = null,
        ProjectStatus? status = null,
        decimal? estimatedHours = null,
        DateOnly? dueDate = null,
        bool hasDeliverable = false) =>
        new(projectId, stageId, new StageInput(stageName, description, status, estimatedHours, dueDate, hasDeliverable));

    [Fact]
    public async Task Update_SavesOnceAndReturnsDtoWithNewDataAndTaskCount()
    {
        var design = new StageName(UserId, "Design");
        var project = SavedProject();
        project.AddStage(new StageName(UserId, "Research"));
        var stage = project.AddStage(design, new StageDetails("Old", ProjectStatus.Planning, 3m));
        _projects.TaskCounts[stage.Id] = 4;
        var dueDate = new DateOnly(2027, 3, 1);

        var result = await CreateService(new InMemoryStageNameRepository(design)).UpdateAsync(
            UserId,
            Command(project.Id, stage.Id, "Design", " Wireframes ", ProjectStatus.InProgress, 12.5m, dueDate, true),
            CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(1, _projects.SaveChangesCalls);

        var dto = result.Stage!;
        Assert.Equal(stage.Id, dto.Id);
        Assert.Equal("Design", dto.Name);
        Assert.Equal(1, dto.Position);
        Assert.Equal("Wireframes", dto.Description);
        Assert.Equal(ProjectStatus.InProgress, dto.Status);
        Assert.Equal(12.5m, dto.EstimatedHours);
        Assert.Equal(dueDate, dto.DueDate);
        Assert.True(dto.HasDeliverable);
        Assert.Equal(4, dto.TaskCount);
        Assert.NotNull(stage.UpdatedAt);
    }

    [Fact]
    public async Task Update_WithoutOptionalFields_ClearsDetailsAndDefaultsToPlanning()
    {
        var design = new StageName(UserId, "Design");
        var project = SavedProject();
        var stage = project.AddStage(
            design, new StageDetails("Old", ProjectStatus.Finished, 3m, new DateOnly(2027, 1, 1), HasDeliverable: true));

        var result = await CreateService(new InMemoryStageNameRepository(design)).UpdateAsync(
            UserId, Command(project.Id, stage.Id), CancellationToken.None);

        var dto = result.Stage!;
        Assert.Equal(ProjectStatus.Planning, dto.Status);
        Assert.Null(dto.Description);
        Assert.Null(dto.EstimatedHours);
        Assert.Null(dto.DueDate);
        Assert.False(dto.HasDeliverable);
    }

    [Fact]
    public async Task Update_ToExistingTypeIgnoringCase_ReusesIt()
    {
        var testing = new StageName(UserId, "Testing");
        var stageNames = new InMemoryStageNameRepository(testing);
        var project = SavedProject();
        var stage = project.AddStage(new StageName(UserId, "Design"));

        var result = await CreateService(stageNames).UpdateAsync(
            UserId, Command(project.Id, stage.Id, "  testing "), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Empty(stageNames.Added);
        Assert.Equal("Testing", result.Stage!.Name);
        Assert.Equal(testing.Id, stage.StageNameId);
    }

    [Fact]
    public async Task Update_ToNewType_CreatesStageNameForTheUser()
    {
        var stageNames = new InMemoryStageNameRepository(new StageName(OtherUserId, "Testing"));
        var project = SavedProject();
        var stage = project.AddStage(new StageName(UserId, "Design"));

        var result = await CreateService(stageNames).UpdateAsync(
            UserId, Command(project.Id, stage.Id, "Testing"), CancellationToken.None);

        Assert.True(result.Succeeded);
        var created = Assert.Single(stageNames.Added);
        Assert.Equal(UserId, created.UserId);
        Assert.Equal("Testing", created.Name);
        Assert.Equal(created.Id, stage.StageNameId);
    }

    [Fact]
    public async Task Update_ToTypeOfAnotherStage_ReturnsStageAlreadyExists()
    {
        var design = new StageName(UserId, "Design");
        var development = new StageName(UserId, "Development");
        var project = SavedProject();
        project.AddStage(design);
        var stage = project.AddStage(development);

        var result = await CreateService(new InMemoryStageNameRepository(design, development)).UpdateAsync(
            UserId, Command(project.Id, stage.Id, "DESIGN"), CancellationToken.None);

        Assert.Equal(UpdateStageError.StageAlreadyExists, result.Error);
        Assert.Equal(development.Id, stage.StageNameId);
        Assert.Null(stage.UpdatedAt);
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    [Fact]
    public async Task Update_StageOfProjectOfAnotherUser_ReturnsProjectNotFound()
    {
        var project = SavedProject(userId: OtherUserId);
        var stage = project.AddStage(new StageName(OtherUserId, "Design"));

        var result = await CreateService().UpdateAsync(
            UserId, Command(project.Id, stage.Id, "Testing"), CancellationToken.None);

        Assert.Equal(UpdateStageError.ProjectNotFound, result.Error);
        Assert.Null(stage.UpdatedAt);
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    [Fact]
    public async Task Update_StageOfAnotherProject_ReturnsStageNotFound()
    {
        var project = SavedProject();
        project.AddStage(new StageName(UserId, "Design"));
        var otherStage = SavedProject().AddStage(new StageName(UserId, "Testing"));

        var result = await CreateService().UpdateAsync(
            UserId, Command(project.Id, otherStage.Id), CancellationToken.None);

        Assert.Equal(UpdateStageError.StageNotFound, result.Error);
        Assert.Null(otherStage.UpdatedAt);
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    [Fact]
    public async Task Update_GenericStage_ReturnsGenericStageWithoutCreatingTheType()
    {
        var stageNames = new InMemoryStageNameRepository();
        var project = SavedProject(hasStages: false);
        var generic = Assert.Single(project.Stages);

        var result = await CreateService(stageNames).UpdateAsync(
            UserId, Command(project.Id, generic.Id), CancellationToken.None);

        Assert.Equal(UpdateStageError.GenericStage, result.Error);
        Assert.Null(generic.StageNameId);
        Assert.Empty(stageNames.Added);
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    public static TheoryData<UpdateStageCommand> InvalidCommands()
    {
        var id = Guid.NewGuid();
        return
        [
            Command(Guid.Empty, id),
            Command(id, Guid.Empty),
            Command(id, id, stageName: ""),
            Command(id, id, stageName: "   "),
            Command(id, id, stageName: new string('a', StageName.NameMaxLength + 1)),
            Command(id, id, description: new string('a', Stage.DescriptionMaxLength + 1)),
            Command(id, id, status: (ProjectStatus)99),
            Command(id, id, estimatedHours: -1),
            Command(id, id, estimatedHours: Stage.EstimatedHoursMax + 0.01m),
        ];
    }

    [Theory]
    [MemberData(nameof(InvalidCommands))]
    public async Task Update_WithInvalidData_ReturnsInvalidDataWithoutLoadingOrSaving(UpdateStageCommand command)
    {
        var loads = 0;
        _projects.LoadForUpdate = () =>
        {
            loads++;
            return SavedProject();
        };

        var result = await CreateService().UpdateAsync(UserId, command, CancellationToken.None);

        Assert.Equal(UpdateStageError.InvalidData, result.Error);
        Assert.Equal(0, loads);
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    [Fact]
    public async Task Update_WhenAnotherRequestSavedTheSameNewStageName_RetriesOnceReusingIt()
    {
        var stageNames = new InMemoryStageNameRepository();
        var project = SavedProject();
        var stage = project.AddStage(new StageName(UserId, "Design"));
        var loads = 0;
        _projects.LoadForUpdate = () =>
        {
            loads++;
            return project;
        };
        _projects.FailNextSaveWithNameConflict = true;

        var result = await CreateService(stageNames).UpdateAsync(
            UserId, Command(project.Id, stage.Id, "Testing"), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(2, loads);
        Assert.Equal(2, _projects.SaveChangesCalls);

        // The second attempt found "Testing" and reused it instead of adding it again.
        var stageName = Assert.Single(stageNames.Added);
        Assert.Equal(stageName.Id, stage.StageNameId);
        Assert.Equal("Testing", result.Stage!.Name);
    }
}
