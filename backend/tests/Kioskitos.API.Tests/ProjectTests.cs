using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class ProjectTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid ClientId = Guid.NewGuid();

    private static Project CreateProject(
        string name = "Website",
        bool hasStages = false,
        string? description = null,
        string? objectives = null,
        string? scope = null,
        DateOnly? dueDate = null) =>
        new(UserId, ClientId, name, description, objectives, scope, hasStages, dueDate);

    [Fact]
    public void Constructor_AssociatesProjectWithUserAndClient()
    {
        var project = CreateProject(name: "  Website  ");

        Assert.NotEqual(Guid.Empty, project.Id);
        Assert.Equal(UserId, project.UserId);
        Assert.Equal(ClientId, project.ClientId);
        Assert.Equal("Website", project.Name);
    }

    [Fact]
    public void Constructor_DefaultsStatusToPlanning()
    {
        Assert.Equal(ProjectStatus.Planning, CreateProject().Status);
    }

    [Fact]
    public void Constructor_UsesGivenStatus()
    {
        var project = new Project(
            UserId, ClientId, "Website", null, null, null, false, null, ProjectStatus.InProgress);

        Assert.Equal(ProjectStatus.InProgress, project.Status);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData(null)]
    public void Constructor_WithoutName_Throws(string? name)
    {
        Assert.Throws<ArgumentException>(() => CreateProject(name: name!));
    }

    [Fact]
    public void Constructor_WithoutClient_Throws()
    {
        Assert.Throws<ArgumentException>(
            () => new Project(UserId, Guid.Empty, "Website", null, null, null, false, null));
    }

    [Fact]
    public void Constructor_WithoutUser_Throws()
    {
        Assert.Throws<ArgumentException>(
            () => new Project(Guid.Empty, ClientId, "Website", null, null, null, false, null));
    }

    [Fact]
    public void Constructor_WithUndefinedStatus_Throws()
    {
        Assert.Throws<ArgumentOutOfRangeException>(
            () => new Project(UserId, ClientId, "Website", null, null, null, false, null, (ProjectStatus)99));
    }

    [Fact]
    public void Constructor_NormalizesEmptyOptionalFieldsToNull()
    {
        var project = CreateProject(description: "", objectives: "   ", scope: null);

        Assert.Null(project.Description);
        Assert.Null(project.Objectives);
        Assert.Null(project.Scope);
        Assert.Null(project.DueDate);
        Assert.Empty(project.Tags);
    }

    [Fact]
    public void Constructor_TrimsOptionalFields()
    {
        var dueDate = new DateOnly(2027, 3, 1);
        var project = CreateProject(
            description: " Description ", objectives: " Objectives ", scope: " Scope ", dueDate: dueDate);

        Assert.Equal("Description", project.Description);
        Assert.Equal("Objectives", project.Objectives);
        Assert.Equal("Scope", project.Scope);
        Assert.Equal(dueDate, project.DueDate);
    }

    [Fact]
    public void Constructor_WithoutStages_CreatesSingleGenericStage()
    {
        var project = CreateProject(hasStages: false);

        Assert.False(project.HasStages);
        var stage = Assert.Single(project.Stages);
        Assert.True(stage.IsGeneric);
        Assert.Equal(project.Id, stage.ProjectId);
        Assert.Equal(ProjectStatus.Planning, stage.Status);
        Assert.Null(stage.StageNameId);
        Assert.Null(stage.Description);
        Assert.False(stage.HasDeliverable);
        Assert.Null(stage.EstimatedHours);
        Assert.Null(stage.DueDate);
    }

    [Fact]
    public void Constructor_WithStages_CreatesNoStages()
    {
        var project = CreateProject(hasStages: true);

        Assert.True(project.HasStages);
        Assert.Empty(project.Stages);
    }

    [Fact]
    public void AddTag_AssociatesTag()
    {
        var project = CreateProject();
        var tag = new Tag(UserId, "Web");

        project.AddTag(tag);

        var projectTag = Assert.Single(project.Tags);
        Assert.Equal(project.Id, projectTag.ProjectId);
        Assert.Equal(tag.Id, projectTag.TagId);
    }

    [Fact]
    public void AddTag_SameTagTwice_DoesNotDuplicate()
    {
        var project = CreateProject();
        var tag = new Tag(UserId, "Web");

        project.AddTag(tag);
        project.AddTag(tag);

        Assert.Single(project.Tags);
    }

    [Fact]
    public void AddTag_FromAnotherUser_Throws()
    {
        var project = CreateProject();
        var foreignTag = new Tag(Guid.NewGuid(), "Web");

        Assert.Throws<InvalidOperationException>(() => project.AddTag(foreignTag));
        Assert.Empty(project.Tags);
    }

    [Fact]
    public void AddStage_CreatesNamedStagesInOrder()
    {
        var project = CreateProject(hasStages: true);
        var design = new StageName(UserId, "Design");
        var development = new StageName(UserId, "Development");

        project.AddStage(design);
        project.AddStage(development);

        Assert.Collection(
            project.Stages,
            s =>
            {
                Assert.False(s.IsGeneric);
                Assert.Equal(design.Id, s.StageNameId);
                Assert.Equal(0, s.Position);
                Assert.Equal(ProjectStatus.Planning, s.Status);
                Assert.Equal(project.Id, s.ProjectId);
                Assert.Null(s.Description);
                Assert.Null(s.EstimatedHours);
                Assert.Null(s.DueDate);
                Assert.False(s.HasDeliverable);
            },
            s =>
            {
                Assert.Equal(development.Id, s.StageNameId);
                Assert.Equal(1, s.Position);
            });
    }

    [Fact]
    public void AddStage_OnProjectWithoutStages_Throws()
    {
        var project = CreateProject(hasStages: false);

        Assert.Throws<InvalidOperationException>(() => project.AddStage(new StageName(UserId, "Design")));
        Assert.True(Assert.Single(project.Stages).IsGeneric);
    }

    [Fact]
    public void AddStage_FromAnotherUser_Throws()
    {
        var project = CreateProject(hasStages: true);

        Assert.Throws<InvalidOperationException>(
            () => project.AddStage(new StageName(Guid.NewGuid(), "Design")));
        Assert.Empty(project.Stages);
    }

    [Fact]
    public void AddStage_SameNameTwice_Throws()
    {
        var project = CreateProject(hasStages: true);
        var design = new StageName(UserId, "Design");
        project.AddStage(design);

        Assert.Throws<InvalidOperationException>(() => project.AddStage(design));
        Assert.Single(project.Stages);
    }

    [Fact]
    public void AddStage_WithDetails_StoresThem()
    {
        var project = CreateProject(hasStages: true);
        var dueDate = new DateOnly(2027, 3, 1);

        var stage = project.AddStage(
            new StageName(UserId, "Design"),
            new StageDetails("  Wireframes  ", ProjectStatus.InProgress, 12.5m, dueDate, HasDeliverable: true));

        Assert.Equal("Wireframes", stage.Description);
        Assert.Equal(ProjectStatus.InProgress, stage.Status);
        Assert.Equal(12.5m, stage.EstimatedHours);
        Assert.Equal(dueDate, stage.DueDate);
        Assert.True(stage.HasDeliverable);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void AddStage_WithBlankDescription_StoresNull(string description)
    {
        var project = CreateProject(hasStages: true);

        var stage = project.AddStage(new StageName(UserId, "Design"), new StageDetails(description));

        Assert.Null(stage.Description);
    }

    [Fact]
    public void AddStage_WithTooLongDescription_Throws()
    {
        var project = CreateProject(hasStages: true);
        var details = new StageDetails(new string('a', Stage.DescriptionMaxLength + 1));

        Assert.Throws<ArgumentException>(() => project.AddStage(new StageName(UserId, "Design"), details));
        Assert.Empty(project.Stages);
    }

    [Fact]
    public void AddStage_WithUndefinedStatus_Throws()
    {
        var project = CreateProject(hasStages: true);
        var details = new StageDetails(Status: (ProjectStatus)99);

        Assert.Throws<ArgumentOutOfRangeException>(
            () => project.AddStage(new StageName(UserId, "Design"), details));
        Assert.Empty(project.Stages);
    }

    [Theory]
    [InlineData(-0.5)]
    [InlineData(1_000_000)]
    public void AddStage_WithEstimatedHoursOutOfRange_Throws(double hours)
    {
        var project = CreateProject(hasStages: true);
        var details = new StageDetails(EstimatedHours: (decimal)hours);

        Assert.Throws<ArgumentOutOfRangeException>(
            () => project.AddStage(new StageName(UserId, "Design"), details));
        Assert.Empty(project.Stages);
    }

    [Fact]
    public void AddStage_WithZeroEstimatedHours_IsAllowed()
    {
        var project = CreateProject(hasStages: true);

        var stage = project.AddStage(new StageName(UserId, "Design"), new StageDetails(EstimatedHours: 0));

        Assert.Equal(0m, stage.EstimatedHours);
    }

    [Fact]
    public void UpdateDetails_ReplacesDataAndSetsUpdatedAt_WithoutTouchingStages()
    {
        var userId = Guid.NewGuid();
        var project = new Project(userId, Guid.NewGuid(), "Website", "Old", null, null, false, null);
        var stageId = Assert.Single(project.Stages).Id;
        var newClientId = Guid.NewGuid();

        project.UpdateDetails(newClientId, "  App ", "  ", "Goals", null, ProjectStatus.InProgress, new DateOnly(2027, 5, 1));

        Assert.Equal(newClientId, project.ClientId);
        Assert.Equal("App", project.Name);
        Assert.Null(project.Description); // blank optional text becomes null
        Assert.Equal("Goals", project.Objectives);
        Assert.Equal(ProjectStatus.InProgress, project.Status);
        Assert.NotNull(project.UpdatedAt);
        Assert.Equal(stageId, Assert.Single(project.Stages).Id);
    }

    [Fact]
    public void UpdateDetails_WithoutName_Throws()
    {
        var project = new Project(Guid.NewGuid(), Guid.NewGuid(), "Website", null, null, null, false, null);

        Assert.Throws<ArgumentException>(() =>
            project.UpdateDetails(project.ClientId, " ", null, null, null, ProjectStatus.Planning, null));
    }

    [Fact]
    public void ReplaceTags_RemovesDroppedAndAddsNew()
    {
        var userId = Guid.NewGuid();
        var project = new Project(userId, Guid.NewGuid(), "Website", null, null, null, false, null);
        var kept = new Tag(userId, "Branding");
        var dropped = new Tag(userId, "Old");
        var added = new Tag(userId, "Web");
        project.AddTag(kept);
        project.AddTag(dropped);

        project.ReplaceTags([kept, added]);

        Assert.Equal(
            new[] { kept.Id, added.Id }.Order(),
            project.Tags.Select(pt => pt.TagId).Order());
    }

    [Fact]
    public void ReplaceTags_WithTagOfAnotherUser_ThrowsAndKeepsCurrentTags()
    {
        var userId = Guid.NewGuid();
        var project = new Project(userId, Guid.NewGuid(), "Website", null, null, null, false, null);
        var mine = new Tag(userId, "Branding");
        project.AddTag(mine);

        Assert.Throws<InvalidOperationException>(() =>
            project.ReplaceTags([new Tag(Guid.NewGuid(), "Foreign")]));
        Assert.Equal(mine.Id, Assert.Single(project.Tags).TagId);
    }
}
