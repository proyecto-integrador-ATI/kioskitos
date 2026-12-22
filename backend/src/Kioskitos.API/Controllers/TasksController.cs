using Kioskitos.Application.ProjectTasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Kioskitos.API.Controllers;

/// <summary>
/// Tasks across every project of the user, for the planning screen. Creating and editing a task
/// still happens under its project (<see cref="ProjectTasksController"/>).
/// </summary>
[ApiController]
[Authorize]
[Route("api/tasks")]
public sealed class TasksController(UserTaskQueryService queryService) : ControllerBase
{
    /// <summary>
    /// One of three lists:
    /// the planned blocks that overlap [from, to), ordered by start (<c>?from=&amp;to=</c>);
    /// the pending tasks with no block ending after <c>since</c>, by default now
    /// (<c>?unplanned=true&amp;since=</c>, where since is the start of the user's day);
    /// or every pending task (<c>?pending=true</c>). Both task lists are ordered by priority, due
    /// date and name.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<UserTaskDto>>> List(
        [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to,
        [FromQuery] bool unplanned,
        [FromQuery] DateTimeOffset? since,
        [FromQuery] bool pending,
        CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await queryService.ListAsync(
            userId, new UserTaskListQuery(from, to, unplanned, since, pending), ct);

        return result.Succeeded
            ? Ok(result.Tasks)
            : BadRequest(InvalidQueryProblem());
    }

    private ProblemDetails InvalidQueryProblem()
    {
        var problem = new ProblemDetails
        {
            Status = StatusCodes.Status400BadRequest,
            Title = "Could not list the tasks",
            Detail = "Send exactly one of: from and to (from before to, at most "
                     + $"{UserTaskQueryService.MaxWindow.TotalDays} days apart), unplanned=true "
                     + "(optionally with since) or pending=true.",
            Instance = HttpContext.Request.Path
        };
        problem.Extensions["errorCode"] = "invalid_query";

        return problem;
    }
}
