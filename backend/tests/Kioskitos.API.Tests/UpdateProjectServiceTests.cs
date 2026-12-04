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
        string[]? tags = null) =>
        new(clientId ?? ClientId, name, description, null, null,
            ProjectStatus.InProgress, null, tags ?? []);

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
}