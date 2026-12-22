using Kioskitos.Domain.Entities;

namespace Kioskitos.Application.ProjectProgress;

/// <summary>Progress of a project for its summary tab.</summary>
public sealed class ProjectProgressService(IProjectProgressReader reader)
{
    public const int UpcomingLimit = 5;

    /// <summary>Returns the progress, or null if the project does not exist or belongs to another user.</summary>
    public async Task<ProjectProgressDto?> GetAsync(Guid userId, Guid projectId, CancellationToken ct)
    {
        var data = await reader.ReadAsync(userId, projectId, UpcomingLimit, ct);
        if (data is null)
        {
            return null;
        }

        var (finished, total, percentage) = Progress(data.TaskCounts);
        var byStatus = Enum.GetValues<ProjectStatus>()
            .Select(status => new TaskStatusCountDto(
                status, data.TaskCounts.Where(c => c.Status == status).Sum(c => c.Count)))
            .ToList();

        var stages = data.Stages
            .OrderBy(s => s.Position)
            .Select(s =>
            {
                var stage = Progress(data.TaskCounts.Where(c => c.StageId == s.Id));
                return new StageProgressDto(s.Id, s.Name, s.Status, stage.Finished, stage.Total, stage.Percentage);
            })
            .ToList();

        return new ProjectProgressDto(
            new TaskProgressDto(finished, total, percentage, byStatus), stages, data.UpcomingTasks);
    }

    private static (int Finished, int Total, int Percentage) Progress(IEnumerable<TaskCountRow> counts)
    {
        var active = counts.Where(c => c.Status != ProjectStatus.Discarded).ToList();
        var total = active.Sum(c => c.Count);
        var finished = active.Where(c => c.Status == ProjectStatus.Finished).Sum(c => c.Count);

        return (finished, total, Percentage(finished, total));
    }

    private static int Percentage(int finished, int total)
    {
        if (total == 0)
        {
            return 0;
        }

        var rounded = (int)Math.Round(100m * finished / total, MidpointRounding.AwayFromZero);

        // Rounding must not show 100 % while something is still pending.
        return finished < total ? Math.Min(rounded, 99) : rounded;
    }
}
