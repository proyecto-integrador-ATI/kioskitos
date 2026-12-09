using Kioskitos.Application.Projects;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class AddStageServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid OtherUserId = Guid.NewGuid();
    private static readonly Guid ClientId = Guid.NewGuid();

    private readonly InMemoryProjectRepository _projects = new();

    private AddStageService CreateService(InMemoryStageNameRepository? stageNames = null) =>
        new(_projects, stageNames ?? new InMemoryStageNameRepository());

    private static Project NewProject(bool hasStages = true, Guid? userId = null) =>
        new(userId ?? UserId, ClientId, "Website", null, null, null, hasStages, null);

    private Project SavedProject(bool hasStages = true, Guid? userId = null)
    {
        var project = NewProject(hasStages, userId);
        _projects.Saved.Add(project);
        return project;
    }

    private static AddStageCommand Command(
        Guid projectId,
        string stageName = "Design",
        string? description = null,
        ProjectStatus? status = null,
        decimal? estimatedHours = null,
        DateOnly? dueDate = null,
        bool hasDeliverable = false) =>
        new(projectId, new StageInput(stageName, description, status, estimatedHours, dueDate, hasDeliverable));

    [Fact]
    public async Task Add_SavesStageOnceWithDetailsAndReturnsDto()
    {
        var project = SavedProject();
        var dueDate = new DateOnly(2027, 3, 1);

        var result = await CreateService().AddAsync(
            UserId,
            Command(project.Id, "Design", " Wireframes ", ProjectStatus.InProgress, 12.5m, dueDate, true),
            CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(1, _projects.SaveChangesCalls);

        var stage = Assert.Single(project.Stages);
        var dto = result.Stage!;
        Assert.Equal(stage.Id, dto.Id);
        Assert.Equal("Design", dto.Name);
        Assert.Equal(0, dto.Position);
        Assert.Equal("Wireframes", dto.Description);
        Assert.Equal(ProjectStatus.InProgress, dto.Status);
        Assert.Equal(12.5m, dto.EstimatedHours);
        Assert.Equal(dueDate, dto.DueDate);
        Assert.True(dto.HasDeliverable);
    }

    [Fact]
    public async Task Add_WithoutOptionalFields_DefaultsToPlanningAndEmptyDetails()
    {
        var project = SavedProject();

        var result = await CreateService().AddAsync(UserId, Command(project.Id), CancellationToken.None);

        var dto = result.Stage!;
        Assert.Equal(ProjectStatus.Planning, dto.Status);
        Assert.Null(dto.Description);
        Assert.Null(dto.EstimatedHours);
        Assert.Null(dto.DueDate);
        Assert.False(dto.HasDeliverable);
    }

    [Fact]
    public async Task Add_PlacesStageAfterTheExistingOnes()
    {
        var project = SavedProject();
        project.AddStage(new StageName(UserId, "Design"));

        var result = await CreateService().AddAsync(
            UserId, Command(project.Id, "Development"), CancellationToken.None);

        Assert.Equal(1, result.Stage!.Position);
        Assert.Equal(2, project.Stages.Count);
    }

    [Fact]
    public async Task Add_ReusesExistingStageNameIgnoringCase()
    {
        var design = new StageName(UserId, "Design");
        var stageNames = new InMemoryStageNameRepository(design);
        var project = SavedProject();

        var result = await CreateService(stageNames).AddAsync(
            UserId, Command(project.Id, "  design  "), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Empty(stageNames.Added);
        Assert.Equal("Design", result.Stage!.Name);
        Assert.Equal(design.Id, Assert.Single(project.Stages).StageNameId);
    }

    [Fact]
    public async Task Add_WithNewName_CreatesStageNameForTheUser()
    {
        var stageNames = new InMemoryStageNameRepository(new StageName(OtherUserId, "Testing"));
        var project = SavedProject();

        var result = await CreateService(stageNames).AddAsync(
            UserId, Command(project.Id, "Testing"), CancellationToken.None);

        Assert.True(result.Succeeded);
        var created = Assert.Single(stageNames.Added);
        Assert.Equal(UserId, created.UserId);
        Assert.Equal("Testing", created.Name);
    }

    [Fact]
    public async Task Add_ToProjectOfAnotherUser_ReturnsProjectNotFound()
    {
        var project = SavedProject(userId: OtherUserId);

        var result = await CreateService().AddAsync(UserId, Command(project.Id), CancellationToken.None);

        Assert.Equal(AddStageError.ProjectNotFound, result.Error);
        Assert.Empty(project.Stages);
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    [Fact]
    public async Task Add_ToMissingProject_ReturnsProjectNotFound()
    {
        var result = await CreateService().AddAsync(UserId, Command(Guid.NewGuid()), CancellationToken.None);

        Assert.Equal(AddStageError.ProjectNotFound, result.Error);
    }

    [Fact]
    public async Task Add_ToProjectWithoutStages_ReturnsProjectWithoutStagesAndKeepsGenericStage()
    {
        var stageNames = new InMemoryStageNameRepository();
        var project = SavedProject(hasStages: false);

        var result = await CreateService(stageNames).AddAsync(
            UserId, Command(project.Id), CancellationToken.None);

        Assert.Equal(AddStageError.ProjectWithoutStages, result.Error);
        Assert.True(Assert.Single(project.Stages).IsGeneric);
        Assert.Empty(stageNames.Added);
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    [Fact]
    public async Task Add_StageNameAlreadyInProject_ReturnsStageAlreadyExists()
    {
        var design = new StageName(UserId, "Design");
        var project = SavedProject();
        project.AddStage(design);

        var result = await CreateService(new InMemoryStageNameRepository(design)).AddAsync(
            UserId, Command(project.Id, "DESIGN"), CancellationToken.None);

        Assert.Equal(AddStageError.StageAlreadyExists, result.Error);
        Assert.Single(project.Stages);
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    public static TheoryData<AddStageCommand> InvalidCommands()
    {
        var id = Guid.NewGuid();
        return
        [
            Command(Guid.Empty),
            Command(id, stageName: ""),
            Command(id, stageName: "   "),
            Command(id, stageName: new string('a', StageName.NameMaxLength + 1)),
            Command(id, description: new string('a', Stage.DescriptionMaxLength + 1)),
            Command(id, status: (ProjectStatus)99),
            Command(id, estimatedHours: -1),
            Command(id, estimatedHours: Stage.EstimatedHoursMax + 0.01m),
        ];
    }

    [Theory]
    [MemberData(nameof(InvalidCommands))]
    public async Task Add_WithInvalidData_ReturnsInvalidDataWithoutLoadingOrSaving(AddStageCommand command)
    {
        var loads = 0;
        _projects.LoadForUpdate = () =>
        {
            loads++;
            return NewProject();
        };

        var result = await CreateService().AddAsync(UserId, command, CancellationToken.None);

        Assert.Equal(AddStageError.InvalidData, result.Error);
        Assert.Equal(0, loads);
        Assert.Equal(0, _projects.SaveChangesCalls);
    }

    [Fact]
    public async Task Add_WhenAnotherRequestSavedTheSameNewStageName_RetriesOnceReusingIt()
    {
        var stageNames = new InMemoryStageNameRepository();
        Project? lastLoaded = null;
        _projects.LoadForUpdate = () => lastLoaded = NewProject();
        _projects.FailNextSaveWithNameConflict = true;

        var result = await CreateService(stageNames).AddAsync(
            UserId, Command(Guid.NewGuid(), "Testing"), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(2, _projects.SaveChangesCalls);

        // The second attempt found "Testing" and reused it instead of adding it again.
        var stageName = Assert.Single(stageNames.Added);
        var stage = Assert.Single(lastLoaded!.Stages);
        Assert.Equal(stageName.Id, stage.StageNameId);
        Assert.Equal(stage.Id, result.Stage!.Id);
    }
}
