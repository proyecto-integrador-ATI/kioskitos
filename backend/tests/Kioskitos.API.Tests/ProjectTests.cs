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
    public void UpdateStage_ReplacesTypeAndDetailsAndSetsUpdatedAt_KeepingPositionAndCreation()
    {
        var project = CreateProject(hasStages: true);
        project.AddStage(new StageName(UserId, "Design"));
        var stage = project.AddStage(
            new StageName(UserId, "Development"),
            new StageDetails("Old", ProjectStatus.Planning, 3m, new DateOnly(2027, 1, 1), HasDeliverable: true));
        var createdAt = stage.CreatedAt;
        var testing = new StageName(UserId, "Testing");
        var dueDate = new DateOnly(2027, 4, 1);

        var updated = project.UpdateStage(
            stage.Id, testing, new StageDetails("  QA  ", ProjectStatus.InProgress, 8.5m, dueDate, HasDeliverable: false));

        Assert.Same(stage, updated);
        Assert.Equal(testing.Id, updated.StageNameId);
        Assert.Same(testing, updated.StageName);
        Assert.Equal("QA", updated.Description);
        Assert.Equal(ProjectStatus.InProgress, updated.Status);
        Assert.Equal(8.5m, updated.EstimatedHours);
        Assert.Equal(dueDate, updated.DueDate);
        Assert.False(updated.HasDeliverable);
        Assert.Equal(1, updated.Position);
        Assert.Equal(createdAt, updated.CreatedAt);
        Assert.NotNull(updated.UpdatedAt);
        Assert.Equal(2, project.Stages.Count);
    }

    [Fact]
    public void UpdateStage_KeepingItsOwnType_IsAllowed()
    {
        var project = CreateProject(hasStages: true);
        var design = new StageName(UserId, "Design");
        var stage = project.AddStage(design);

        project.UpdateStage(stage.Id, design, new StageDetails("Wireframes"));

        Assert.Equal(design.Id, stage.StageNameId);
        Assert.Equal("Wireframes", stage.Description);
    }

    [Fact]
    public void UpdateStage_WithTypeOfAnotherStage_Throws()
    {
        var project = CreateProject(hasStages: true);
        var design = new StageName(UserId, "Design");
        project.AddStage(design);
        var stage = project.AddStage(new StageName(UserId, "Development"));

        Assert.Throws<InvalidOperationException>(() => project.UpdateStage(stage.Id, design, StageDetails.Empty));
        Assert.Null(stage.UpdatedAt);
    }

    [Fact]
    public void UpdateStage_WithTypeOfAnotherUser_Throws()
    {
        var project = CreateProject(hasStages: true);
        var stage = project.AddStage(new StageName(UserId, "Design"));

        Assert.Throws<InvalidOperationException>(
            () => project.UpdateStage(stage.Id, new StageName(Guid.NewGuid(), "Testing"), StageDetails.Empty));
    }

    [Fact]
    public void UpdateStage_GenericStage_Throws()
    {
        var project = CreateProject(hasStages: false);
        var generic = Assert.Single(project.Stages);

        Assert.Throws<InvalidOperationException>(
            () => project.UpdateStage(generic.Id, new StageName(UserId, "Design"), StageDetails.Empty));
        Assert.Null(generic.StageNameId);
        Assert.Null(generic.UpdatedAt);
    }

    [Fact]
    public void UpdateStage_UnknownStage_Throws()
    {
        var project = CreateProject(hasStages: true);
        project.AddStage(new StageName(UserId, "Design"));

        Assert.Throws<ArgumentException>(
            () => project.UpdateStage(Guid.NewGuid(), new StageName(UserId, "Testing"), StageDetails.Empty));
    }

    [Fact]
    public void UpdateStage_WithInvalidDetails_ThrowsAndLeavesStageUntouched()
    {
        var project = CreateProject(hasStages: true);
        var design = new StageName(UserId, "Design");
        var stage = project.AddStage(design, new StageDetails("Wireframes", EstimatedHours: 4m));

        Assert.Throws<ArgumentOutOfRangeException>(() => project.UpdateStage(
            stage.Id, new StageName(UserId, "Testing"), new StageDetails("QA", EstimatedHours: -1m)));

        Assert.Equal(design.Id, stage.StageNameId);
        Assert.Equal("Wireframes", stage.Description);
        Assert.Equal(4m, stage.EstimatedHours);
        Assert.Null(stage.UpdatedAt);
    }

    [Fact]
    public void RemoveStage_RemovesItAndRenumbersTheRemainingStages()
    {
        var project = CreateProject(hasStages: true);
        var design = project.AddStage(new StageName(UserId, "Design"));
        var development = project.AddStage(new StageName(UserId, "Development"));
        var testing = project.AddStage(new StageName(UserId, "Testing"));

        var removed = project.RemoveStage(development.Id);

        Assert.Same(development, removed);
        Assert.Equal([design.Id, testing.Id], project.Stages.OrderBy(s => s.Position).Select(s => s.Id));
        Assert.Equal(0, design.Position);
        Assert.Equal(1, testing.Position);
        Assert.Null(testing.UpdatedAt); // renumbering is not a user edit
    }

    [Fact]
    public void RemoveStage_ThenAddStage_PlacesNewStageAtTheEnd()
    {
        var project = CreateProject(hasStages: true);
        var design = project.AddStage(new StageName(UserId, "Design"));
        project.AddStage(new StageName(UserId, "Development"));
        var testing = project.AddStage(new StageName(UserId, "Testing"));
        project.RemoveStage(design.Id);

        var deploy = project.AddStage(new StageName(UserId, "Deploy"));

        Assert.Equal(2, deploy.Position);
        Assert.Equal(1, testing.Position);
        Assert.Equal([0, 1, 2], project.Stages.Select(s => s.Position).Order());
    }

    [Fact]
    public void AddStageAndRemoveStage_BumpStagesVersion()
    {
        var project = CreateProject(hasStages: true);
        Assert.Equal(0, project.StagesVersion);

        var design = project.AddStage(new StageName(UserId, "Design"));
        var development = project.AddStage(new StageName(UserId, "Development"));
        Assert.Equal(2, project.StagesVersion);

        project.RemoveStage(design.Id);
        Assert.Equal(3, project.StagesVersion);

        // Editing a stage or the project keeps the stage list and its positions, so they do not count.
        project.UpdateStage(development.Id, new StageName(UserId, "Testing"), new StageDetails());
        project.UpdateDetails(ClientId, "Renamed", null, null, null, ProjectStatus.Planning, null);
        Assert.Equal(3, project.StagesVersion);
    }

    [Fact]
    public void UpdateDetailsAndChangeStatus_BumpVersion_StageChangesDoNot()
    {
        var project = CreateProject(hasStages: true);
        Assert.Equal(0, project.Version);

        project.UpdateDetails(ClientId, "Renamed", null, null, null, ProjectStatus.Planning, null);
        project.ChangeStatus(ProjectStatus.Blocked);
        Assert.Equal(2, project.Version);

        project.AddStage(new StageName(UserId, "Design"));
        Assert.Equal(2, project.Version);
    }

    [Fact]
    public void ChangeStatus_ChangesOnlyTheStatus()
    {
        var project = CreateProject();
        var name = project.Name;

        project.ChangeStatus(ProjectStatus.Finished);

        Assert.Equal(ProjectStatus.Finished, project.Status);
        Assert.Equal(name, project.Name);
        Assert.NotNull(project.UpdatedAt);
    }

    [Fact]
    public void ChangeStatus_WithUndefinedStatus_Throws()
    {
        var project = CreateProject();

        Assert.Throws<ArgumentOutOfRangeException>(() => project.ChangeStatus((ProjectStatus)99));
        Assert.Equal(0, project.Version);
    }

    [Fact]
    public void RemoveStage_LastNamedStage_LeavesProjectWithoutStages()
    {
        var project = CreateProject(hasStages: true);
        var design = project.AddStage(new StageName(UserId, "Design"));

        project.RemoveStage(design.Id);

        Assert.Empty(project.Stages);
        Assert.True(project.HasStages);
    }

    [Fact]
    public void RemoveStage_ReleasesItsTypeForANewStage()
    {
        var project = CreateProject(hasStages: true);
        var design = new StageName(UserId, "Design");
        var stage = project.AddStage(design);
        project.RemoveStage(stage.Id);

        var again = project.AddStage(design);

        Assert.Equal(design.Id, again.StageNameId);
    }

    [Fact]
    public void RemoveStage_GenericStage_ThrowsAndKeepsIt()
    {
        var project = CreateProject(hasStages: false);
        var generic = Assert.Single(project.Stages);

        Assert.Throws<InvalidOperationException>(() => project.RemoveStage(generic.Id));
        Assert.Same(generic, Assert.Single(project.Stages));
    }

    [Fact]
    public void RemoveStage_UnknownStage_ThrowsAndKeepsStages()
    {
        var project = CreateProject(hasStages: true);
        var design = project.AddStage(new StageName(UserId, "Design"));

        Assert.Throws<ArgumentException>(() => project.RemoveStage(Guid.NewGuid()));
        Assert.Same(design, Assert.Single(project.Stages));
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
