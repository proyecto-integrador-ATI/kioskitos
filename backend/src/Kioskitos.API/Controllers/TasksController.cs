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
    /// Either the planned tasks whose slot overlaps [from, to), ordered by start
    /// (<c>?from=&amp;to=</c>), or the pending unplanned tasks, ordered by priority, due date and
    /// name (<c>?unplanned=true</c>).
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<UserTaskDto>>> List(
        [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to,
        [FromQuery] bool unplanned,
        CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await queryService.ListAsync(userId, new UserTaskListQuery(from, to, unplanned), ct);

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
            Detail = "Send either from and to (from before to, at most "
                     + $"{UserTaskQueryService.MaxWindow.TotalDays} days apart) or unplanned=true, not both.",
            Instance = HttpContext.Request.Path
        };
        problem.Extensions["errorCode"] = "invalid_query";

        return problem;
    }
}
