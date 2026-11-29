using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class ProjectTaskTests
{
    private static readonly Guid StageId = Guid.NewGuid();

    [Fact]
    public void Constructor_TrimsTextAndStartsWithoutLoggedHours()
    {
        var task = new ProjectTask(StageId, "  Wireframes ", "   ", 3.5m, null, false, " Ask for the logo ");

        Assert.Equal("Wireframes", task.Name);
        Assert.Null(task.Description);
        Assert.Equal("Ask for the logo", task.Comments);
        Assert.Equal(ProjectStatus.Planning, task.Status);
        Assert.Equal(0, task.LoggedHours);
        Assert.Equal(task.CreatedAt, task.UpdatedAt);
    }

    [Fact]
    public void Constructor_WithoutName_Throws() =>
        Assert.Throws<ArgumentException>(() => new ProjectTask(StageId, " ", null, null, null, false, null));

    [Fact]
    public void Constructor_WithNegativeHours_Throws() =>
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            new ProjectTask(StageId, "Wireframes", null, -1, null, false, null));

    [Fact]
    public void Update_ReplacesDataKeepsLoggedHoursAndTouchesUpdatedAt()
    {
        var task = new ProjectTask(StageId, "Wireframes", "Old", 2, null, false, null);
        var createdAt = task.CreatedAt;
        var newStageId = Guid.NewGuid();

        task.Update(newStageId, " Landing ", "  ", ProjectStatus.InProgress, 5, new DateOnly(2027, 1, 10), true, " Call ");

        Assert.Equal(newStageId, task.StageId);
        Assert.Equal("Landing", task.Name);
        Assert.Null(task.Description);
        Assert.Equal(ProjectStatus.InProgress, task.Status);
        Assert.Equal(5, task.EstimatedHours);
        Assert.Equal(new DateOnly(2027, 1, 10), task.DueDate);
        Assert.True(task.HasDeliverable);
        Assert.Equal("Call", task.Comments);
        Assert.Equal(0, task.LoggedHours);
        Assert.Equal(createdAt, task.CreatedAt);
        Assert.True(task.UpdatedAt >= createdAt);
    }

    [Fact]
    public void Update_WithoutName_ThrowsAndKeepsData()
    {
        var task = new ProjectTask(StageId, "Wireframes", null, null, null, false, null);

        Assert.Throws<ArgumentException>(() =>
            task.Update(StageId, " ", null, ProjectStatus.Planning, null, null, false, null));
        Assert.Equal("Wireframes", task.Name);
    }

    [Fact]
    public void ChangeStatus_WithUnknownStatus_Throws()
    {
        var task = new ProjectTask(StageId, "Wireframes", null, null, null, false, null);

        Assert.Throws<ArgumentOutOfRangeException>(() => task.ChangeStatus((ProjectStatus)99));
    }

    [Fact]
    public void ReplaceTags_KeepsCommonAddsNewAndDropsTheRest()
    {
        var userId = Guid.NewGuid();
        var web = new Tag(userId, "Web");
        var urgent = new Tag(userId, "Urgent");
        var print = new Tag(userId, "Print");
        var task = new ProjectTask(StageId, "Wireframes", null, null, null, false, null);
        task.AddTag(web);
        task.AddTag(urgent);

        task.ReplaceTags([web, print]);

        Assert.Equal(["Print", "Web"], task.Tags.Select(t => t.Tag.Name).Order());
    }

    [Fact]
    public void AddTag_Twice_KeepsOne()
    {
        var task = new ProjectTask(StageId, "Wireframes", null, null, null, false, null);
        var tag = new Tag(Guid.NewGuid(), "Web");

        task.AddTag(tag);
        task.AddTag(tag);

        Assert.Single(task.Tags);
    }
}