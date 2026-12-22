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

        if (request.StartsAt is not { } startsAt)
        {
            return PlanningProblem(TaskPlanningError.InvalidSlot, "Could not plan the task");
        }

        var command = new PlanTaskCommand(startsAt, request.EndsAt, request.IsAllDay);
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

    [HttpPut("{planningId:guid}")]
    public async Task<ActionResult<TaskPlanningDto>> Reschedule(
        Guid projectId, Guid taskId, Guid planningId, PlanTaskRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        if (request.StartsAt is not { } startsAt)
        {
            return PlanningProblem(TaskPlanningError.InvalidSlot, "Could not move the planned block");
        }

        var command = new PlanTaskCommand(startsAt, request.EndsAt, request.IsAllDay);
        var result = await planningService.RescheduleAsync(userId, projectId, taskId, planningId, command, ct);

        return result.Succeeded
            ? Ok(result.Planning)
            : PlanningProblem(result.Error!.Value, "Could not move the planned block");
    }

    [HttpDelete("{planningId:guid}")]
    public async Task<IActionResult> Remove(Guid projectId, Guid taskId, Guid planningId, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await planningService.RemoveAsync(userId, projectId, taskId, planningId, ct);

        return result.Succeeded
            ? NoContent()
            : PlanningProblem(result.Error!.Value, "Could not remove the planned block");
    }

    private ObjectResult PlanningProblem(TaskPlanningError error, string title)
    {
        var (status, errorCode, detail) = error switch
        {
            TaskPlanningError.TaskNotFound => (
                StatusCodes.Status404NotFound, "task_not_found", "The task does not exist."),
            TaskPlanningError.PlanningNotFound => (
                StatusCodes.Status404NotFound, "planning_not_found", "The task has no such planned block."),
            _ => (
                StatusCodes.Status400BadRequest,
                "invalid_slot",
                "The block needs a start and must end after it; all-day blocks start and end at 00:00 UTC.")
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
