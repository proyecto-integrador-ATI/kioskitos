using Kioskitos.API.Contracts;
using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Kioskitos.API.Controllers;

[ApiController]
[Authorize]
[Route("api/projects/{projectId:guid}/tasks")]
public sealed class ProjectTasksController(
    CreateProjectTaskService createService,
    ProjectTaskQueryService queryService,
    UpdateProjectTaskService updateService,
    DeleteProjectTaskService deleteService) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ProjectTaskSummaryDto>>> List(
        Guid projectId, [FromQuery] ProjectStatus? status, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var tasks = await queryService.ListByProjectAsync(userId, projectId, status, ct);
        return tasks is null ? NotFound() : Ok(tasks);
    }

    [HttpGet("~/api/projects/{projectId:guid}/stages/{stageId:guid}/tasks")]
    public async Task<ActionResult<IReadOnlyList<ProjectTaskSummaryDto>>> ListByStage(
        Guid projectId, Guid stageId, [FromQuery] ProjectStatus? status, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var tasks = await queryService.ListByStageAsync(userId, projectId, stageId, status, ct);
        return tasks is null ? NotFound() : Ok(tasks);
    }

    [HttpGet("{taskId:guid}")]
    public async Task<ActionResult<ProjectTaskDto>> GetById(Guid projectId, Guid taskId, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var task = await queryService.GetByIdAsync(userId, projectId, taskId, ct);
        return task is null ? NotFound() : Ok(task);
    }

    [HttpPost]
    public async Task<ActionResult<ProjectTaskDto>> Create(
        Guid projectId, CreateProjectTaskRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var command = new CreateProjectTaskCommand(
            projectId,
            request.StageId,
            request.Name,
            request.Description,
            request.Status,
            request.Priority,
            request.EstimatedHours,
            request.DueDate,
            request.HasDeliverable,
            request.Comments,
            request.Tags ?? []);

        var result = await createService.CreateAsync(userId, command, ct);

        if (result.Succeeded)
        {
            return CreatedAtAction(nameof(GetById), new { projectId, taskId = result.Task!.Id }, result.Task);
        }

        return result.Error switch
        {
            CreateProjectTaskError.ProjectNotFound => NotFound(TaskProblem(
                StatusCodes.Status404NotFound,
                "project_not_found",
                "The project does not exist.")),
            CreateProjectTaskError.InvalidStage => BadRequest(TaskProblem(
                StatusCodes.Status400BadRequest,
                "invalid_stage",
                "Projects with stages need one of their stages; projects without stages take none.")),
            _ => BadRequest(TaskProblem(
                StatusCodes.Status400BadRequest,
                "invalid_data",
                "The task data is invalid. Check the name, the text lengths, the hours, the status, the priority and the tags."))
        };
    }

    [HttpPut("{taskId:guid}")]
    public async Task<ActionResult<ProjectTaskDto>> Update(
        Guid projectId, Guid taskId, UpdateProjectTaskRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var command = new UpdateProjectTaskCommand(
            request.StageId,
            request.Name,
            request.Description,
            request.Status!.Value,
            request.Priority!.Value,
            request.EstimatedHours,
            request.DueDate,
            request.HasDeliverable,
            request.Comments,
            request.Tags ?? []);

        var result = await updateService.UpdateAsync(userId, projectId, taskId, command, ct);
        return UpdateResponse(result);
    }

    [HttpPatch("{taskId:guid}/status")]
    public async Task<ActionResult<ProjectTaskDto>> ChangeStatus(
        Guid projectId, Guid taskId, ChangeProjectTaskStatusRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await updateService.ChangeStatusAsync(userId, projectId, taskId, request.Status!.Value, ct);
        return UpdateResponse(result);
    }

    [HttpDelete("{taskId:guid}")]
    public async Task<IActionResult> Delete(Guid projectId, Guid taskId, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await deleteService.DeleteAsync(userId, projectId, taskId, ct);

        return result.Succeeded
            ? NoContent()
            : NotFound(TaskProblem(
                StatusCodes.Status404NotFound,
                "task_not_found",
                "The task does not exist.",
                "Could not delete the task"));
    }

    private ActionResult<ProjectTaskDto> UpdateResponse(UpdateProjectTaskResult result)
    {
        const string title = "Could not update the task";

        return result.Error switch
        {
            null => Ok(result.Task),
            UpdateProjectTaskError.TaskNotFound => NotFound(TaskProblem(
                StatusCodes.Status404NotFound,
                "task_not_found",
                "The task does not exist.",
                title)),
            UpdateProjectTaskError.InvalidStage => BadRequest(TaskProblem(
                StatusCodes.Status400BadRequest,
                "invalid_stage",
                "Tasks can only move to another stage of the same project; projects without stages take none.",
                title)),
            _ => BadRequest(TaskProblem(
                StatusCodes.Status400BadRequest,
                "invalid_data",
                "The task data is invalid. Check the name, the text lengths, the hours, the status, the priority and the tags.",
                title))
        };
    }

    private ProblemDetails TaskProblem(
        int status, string errorCode, string detail, string title = "Could not create the task")
    {
        var problem = new ProblemDetails
        {
            Status = status,
            Title = title,
            Detail = detail,
            Instance = HttpContext.Request.Path
        };
        problem.Extensions["errorCode"] = errorCode;

        return problem;
    }
}