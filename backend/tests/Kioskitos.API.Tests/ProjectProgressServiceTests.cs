using Kioskitos.Application.ProjectProgress;
using Kioskitos.Domain.Entities;

namespace Kioskitos.API.Tests;

public sealed class ProjectProgressServiceTests
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid ProjectId = Guid.NewGuid();

    private readonly InMemoryProjectProgressReader _reader = new();

    private Task<ProjectProgressDto?> Get(ProjectProgressData data, Guid? userId = null)
    {
        _reader.Projects[(UserId, ProjectId)] = data;
        return new ProjectProgressService(_reader).GetAsync(userId ?? UserId, ProjectId, CancellationToken.None);
    }

    [Fact]
    public async Task Get_CountsEveryStatusAndLeavesDiscardedOutOfThePercentage()
    {
        var stage = Guid.NewGuid();
        var progress = await Get(new ProjectProgressData(
            [],
            [
                new TaskCountRow(stage, ProjectStatus.Planning, 3),
                new TaskCountRow(stage, ProjectStatus.InProgress, 3),
                new TaskCountRow(stage, ProjectStatus.Finished, 3),
                new TaskCountRow(stage, ProjectStatus.Discarded, 1)
            ],
            []));

        Assert.Equal(3, progress!.Tasks.Finished);
        Assert.Equal(9, progress.Tasks.Total);
        Assert.Equal(33, progress.Tasks.Percentage);
        Assert.Equal(
            [
                new(ProjectStatus.Planning, 3),
                new(ProjectStatus.InProgress, 3),
                new(ProjectStatus.Blocked, 0),
                new(ProjectStatus.InReview, 0),
                new(ProjectStatus.Finished, 3),
                new TaskStatusCountDto(ProjectStatus.Discarded, 1)
            ],
            progress.Tasks.ByStatus);
        Assert.Empty(progress.Stages);
    }

    [Fact]
    public async Task Get_ReturnsStagesInOrderWithTheirOwnProgress()
    {
        var first = new StageRow(Guid.NewGuid(), "Investigación", 0, ProjectStatus.InReview);
        var second = new StageRow(Guid.NewGuid(), "Propuestas", 1, ProjectStatus.Planning);
        var progress = await Get(new ProjectProgressData(
            [second, first],
            [
                new TaskCountRow(first.Id, ProjectStatus.Finished, 2),
                new TaskCountRow(first.Id, ProjectStatus.Blocked, 1),
                new TaskCountRow(first.Id, ProjectStatus.Discarded, 4)
            ],
            []));

        Assert.Equal(
            [
                new StageProgressDto(first.Id, "Investigación", ProjectStatus.InReview, 2, 3, 67),
                new StageProgressDto(second.Id, "Propuestas", ProjectStatus.Planning, 0, 0, 0)
            ],
            progress!.Stages);
    }

    [Theory]
    [InlineData(0, 0, 0)]
    [InlineData(199, 1, 99)]
    [InlineData(4, 0, 100)]
    public async Task Get_Percentage_OnlyReaches100WhenNothingIsPending(int finished, int pending, int expected)
    {
        var stage = Guid.NewGuid();
        var progress = await Get(new ProjectProgressData(
            [],
            [
                new TaskCountRow(stage, ProjectStatus.Finished, finished),
                new TaskCountRow(stage, ProjectStatus.Planning, pending)
            ],
            []));

        Assert.Equal(expected, progress!.Tasks.Percentage);
    }

    [Fact]
    public async Task Get_ProjectOfAnotherUser_ReturnsNull()
    {
        Assert.Null(await Get(new ProjectProgressData([], [], []), userId: Guid.NewGuid()));
    }
}

internal sealed class InMemoryProjectProgressReader : IProjectProgressReader
{
    public Dictionary<(Guid UserId, Guid ProjectId), ProjectProgressData> Projects { get; } = [];

    public Task<ProjectProgressData?> ReadAsync(
        Guid userId, Guid projectId, int upcomingLimit, CancellationToken ct) =>
        Task.FromResult(Projects.GetValueOrDefault((userId, projectId)));
}
