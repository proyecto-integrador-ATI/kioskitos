using Kioskitos.API.Contracts;
using Kioskitos.Application.ProjectTasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Kioskitos.API.Controllers;

/// <summary>
/// The blocks of time a task is planned in. Planning only lives in Kioskitos: it never creates
/// events in Google Calendar and does not change the task's status or due date.
/// </summary>
[ApiController]
[Authorize]
[Route("api/projects/{projectId:guid}/tasks/{taskId:guid}/plannings")]
public sealed class TaskPlanningsController(TaskPlanningService planningService) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<TaskPlanningDto>> Plan(
        Guid projectId, Guid taskId, PlanTaskRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var command = new PlanTaskCommand(request.StartsAt!.Value, request.EndsAt, request.IsAllDay);
        var result = await planningService.PlanAsync(userId, projectId, taskId, command, ct);

        // There is no endpoint for a single block: the location is the task, whose detail lists them.
        return result.Succeeded
            ? CreatedAtAction(
                nameof(ProjectTasksController.GetById),
                "ProjectTasks",
                new { projectId, taskId },
                result.Planning)
            : PlanningProblem(result.Error!.Value, "Could not plan the task");
    }

    private ObjectResult PlanningProblem(TaskPlanningError error, string title)
    {
        var (status, errorCode, detail) = error switch
        {
            TaskPlanningError.TaskNotFound => (
                StatusCodes.Status404NotFound, "task_not_found", "The task does not exist."),
            _ => (
                StatusCodes.Status400BadRequest,
                "invalid_slot",
                "The block must end after it starts; all-day blocks start and end at 00:00 UTC.")
        };

        var problem = new ProblemDetails
        {
            Status = status,
            Title = title,
            Detail = detail,
            Instance = HttpContext.Request.Path
        };
        problem.Extensions["errorCode"] = errorCode;

        return new ObjectResult(problem) { StatusCode = status };
    }
}
