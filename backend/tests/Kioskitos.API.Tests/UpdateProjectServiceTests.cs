using Kioskitos.Application.Projects;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class UpdateProjectServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid OtherUserId = Guid.NewGuid();
    private static readonly Guid ClientId = Guid.NewGuid();
    private static readonly Guid OtherClientId = Guid.NewGuid();
    private static readonly Guid ForeignClientId = Guid.NewGuid();

    private readonly InMemoryProjectRepository _projects = new();
    private readonly FakeClientOwnershipChecker _ownership = new(
        (ClientId, UserId), (OtherClientId, UserId), (ForeignClientId, OtherUserId));

    private UpdateProjectService CreateService(InMemoryTagRepository? tags = null) =>
        new(_projects, tags ?? new InMemoryTagRepository(), _ownership);

    private static UpdateProjectCommand Command(
        string name = "App",
        Guid? clientId = null,
        string? description = null,
        string[]? tags = null,
        int version = 0) =>
        new(clientId ?? ClientId, name, description, null, null,
            ProjectStatus.InProgress, null, tags ?? [], version);

    private async Task<Project> SeedAsync(Guid userId, bool hasStages = false, params Tag[] tags)
    {
        var project = new Project(userId, ClientId, "Website", "Old", "Goals", "Scope",
            hasStages, new DateOnly(2027, 3, 1));
        if (hasStages)
        {
            project.AddStage(new StageName(userId, "Design"));
        }

        foreach (var tag in tags)
        {
            project.AddTag(tag);
        }

        await _projects.AddAsync(project, CancellationToken.None);
        await _projects.SaveChangesAsync(CancellationToken.None);
        return project;
    }

    [Fact]
    public async Task Update_ReplacesDataAndSavesOnce()
    {
        var project = await SeedAsync(UserId);
        var callsBefore = _projects.SaveChangesCalls;

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, Command(clientId: OtherClientId), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(callsBefore + 1, _projects.SaveChangesCalls);
        var dto = result.Project!;
        Assert.Equal("App", dto.Name);
        Assert.Equal(OtherClientId, dto.ClientId);
        Assert.Equal(ProjectStatus.InProgress, dto.Status);
        Assert.Null(dto.Description); // optional fields can be cleared
        Assert.Null(dto.DueDate);
        Assert.NotNull(dto.UpdatedAt);
    }

    [Fact]
    public async Task Update_SyncsTags_ReusingExistingIgnoringCaseAndCreatingNew()
    {
        var branding = new Tag(UserId, "Branding");
        var old = new Tag(UserId, "Old");
        var tags = new InMemoryTagRepository(branding, old);
        var project = await SeedAsync(UserId, tags: [branding, old]);

        var result = await CreateService(tags).UpdateAsync(
            UserId, project.Id, Command(tags: ["branding", "Web"]), CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(["Branding", "Web"], result.Project!.Tags.Select(t => t.Name));
        Assert.Equal("Web", Assert.Single(tags.Added).Name);
    }

    [Fact]
    public async Task Update_DoesNotTouchStages()
    {
        var project = await SeedAsync(UserId, hasStages: true);
        var stageIds = project.Stages.Select(s => s.Id).ToList();

        await CreateService().UpdateAsync(UserId, project.Id, Command(), CancellationToken.None);

        Assert.True(project.HasStages);
        Assert.Equal(stageIds, project.Stages.Select(s => s.Id));
    }

    [Fact]
    public async Task Update_ProjectOfAnotherUser_ReturnsNotFound()
    {
        var project = await SeedAsync(OtherUserId);

        var result = await CreateService().UpdateAsync(UserId, project.Id, Command(), CancellationToken.None);

        Assert.Equal(UpdateProjectError.NotFound, result.Error);
        Assert.Equal("Website", project.Name);
    }

    [Fact]
    public async Task Update_ToClientOfAnotherUser_ReturnsClientNotFound()
    {
        var project = await SeedAsync(UserId);

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, Command(clientId: ForeignClientId), CancellationToken.None);

        Assert.Equal(UpdateProjectError.ClientNotFound, result.Error);
        Assert.Equal(ClientId, project.ClientId);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Update_WithoutName_ReturnsInvalidData(string name)
    {
        var project = await SeedAsync(UserId);

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, Command(name: name), CancellationToken.None);

        Assert.Equal(UpdateProjectError.InvalidData, result.Error);
        Assert.Equal("Website", project.Name);
    }

    [Fact]
    public async Task Update_BumpsTheVersion()
    {
        var project = await SeedAsync(UserId);

        var result = await CreateService().UpdateAsync(UserId, project.Id, Command(), CancellationToken.None);

        Assert.Equal(1, result.Project!.Version);
    }

    [Fact]
    public async Task Update_WithStaleVersion_ReturnsProjectChangedAndKeepsTheNewerSave()
    {
        var project = await SeedAsync(UserId);
        // Another tab saved a new status after this form was opened at version 0.
        project.ChangeStatus(ProjectStatus.Blocked);
        var callsBefore = _projects.SaveChangesCalls;

        var result = await CreateService().UpdateAsync(
            UserId, project.Id, Command(description: "Stale"), CancellationToken.None);

        Assert.Equal(UpdateProjectError.ProjectChanged, result.Error);
        Assert.Equal(callsBefore, _projects.SaveChangesCalls);
        Assert.Equal("Old", project.Description);
        Assert.Equal(ProjectStatus.Blocked, project.Status);
    }

    [Fact]
    public async Task Update_WhenAnotherSaveWinsTheRace_ReturnsProjectChanged()
    {
        var seeded = await SeedAsync(UserId);
        var loads = 0;
        _projects.LoadForUpdate = () =>
        {
            // The first load sees version 0; by the retry another request has saved version 1.
            var fresh = new Project(UserId, ClientId, "Website", "Old", null, null, false, null);
            if (++loads > 1)
            {
                fresh.ChangeStatus(ProjectStatus.Blocked);
            }

            return fresh;
        };
        _projects.FailNextSaveWithConcurrencyConflict = true;

        var result = await CreateService().UpdateAsync(UserId, seeded.Id, Command(), CancellationToken.None);

        Assert.Equal(UpdateProjectError.ProjectChanged, result.Error);
        Assert.Equal(2, loads);
    }

    [Fact]
    public async Task ChangeStatus_ChangesOnlyTheStatusKeepingEditsSavedElsewhere()
    {
        var project = await SeedAsync(UserId);
        // Another tab saved a new description after this page loaded the project.
        project.UpdateDetails(ClientId, "Website", "Newer", "Goals", "Scope",
            ProjectStatus.Planning, new DateOnly(2027, 3, 1));

        var result = await CreateService().ChangeStatusAsync(
            UserId, project.Id, ProjectStatus.Finished, CancellationToken.None);

        Assert.True(result.Succeeded);
        var dto = result.Project!;
        Assert.Equal(ProjectStatus.Finished, dto.Status);
        Assert.Equal("Newer", dto.Description);
        Assert.Equal(new DateOnly(2027, 3, 1), dto.DueDate);
        Assert.Equal(2, dto.Version);
    }

    [Fact]
    public async Task ChangeStatus_WhenAnotherSaveWinsTheRace_RetriesOnTheFreshProject()
    {
        var seeded = await SeedAsync(UserId);
        var loads = 0;
        _projects.LoadForUpdate = () =>
        {
            var fresh = new Project(UserId, ClientId, "Website", "Old", null, null, false, null);
            if (++loads > 1)
            {
                fresh.UpdateDetails(ClientId, "Website", "Newer", null, null, ProjectStatus.Planning, null);
            }

            return fresh;
        };
        _projects.FailNextSaveWithConcurrencyConflict = true;

        var result = await CreateService().ChangeStatusAsync(
            UserId, seeded.Id, ProjectStatus.InReview, CancellationToken.None);

        Assert.True(result.Succeeded);
        Assert.Equal(ProjectStatus.InReview, result.Project!.Status);
        Assert.Equal("Newer", result.Project.Description);
        Assert.Equal(2, loads);
    }

    [Fact]
    public async Task ChangeStatus_ProjectOfAnotherUser_ReturnsNotFound()
    {
        var project = await SeedAsync(OtherUserId);

        var result = await CreateService().ChangeStatusAsync(
            UserId, project.Id, ProjectStatus.Finished, CancellationToken.None);

        Assert.Equal(UpdateProjectError.NotFound, result.Error);
        Assert.Equal(ProjectStatus.Planning, project.Status);
    }

    [Fact]
    public async Task ChangeStatus_WithUndefinedStatus_ReturnsInvalidData()
    {
        var project = await SeedAsync(UserId);

        var result = await CreateService().ChangeStatusAsync(
            UserId, project.Id, (ProjectStatus)99, CancellationToken.None);

        Assert.Equal(UpdateProjectError.InvalidData, result.Error);
    }
}