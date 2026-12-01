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
    public void AddTag_Twice_KeepsOne()
    {
        var task = new ProjectTask(StageId, "Wireframes", null, null, null, false, null);
        var tag = new Tag(Guid.NewGuid(), "Web");

        task.AddTag(tag);
        task.AddTag(tag);

        Assert.Single(task.Tags);
    }
}