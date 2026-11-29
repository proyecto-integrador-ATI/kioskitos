using Kioskitos.API.Contracts;
using Kioskitos.Application.ProjectTasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Kioskitos.API.Controllers;

[ApiController]
[Authorize]
[Route("api/projects/{projectId:guid}/tasks")]
public sealed class ProjectTasksController(CreateProjectTaskService createService) : ControllerBase
{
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
            request.EstimatedHours,
            request.DueDate,
            request.HasDeliverable,
            request.Comments,
            request.Tags ?? []);

        var result = await createService.CreateAsync(userId, command, ct);

        if (result.Succeeded)
        {
            // There is no endpoint to read a single task yet, so no Location header.
            return StatusCode(StatusCodes.Status201Created, result.Task);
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
                "The task data is invalid. Check the name, the text lengths, the hours, the status and the tags."))
        };
    }

    private ProblemDetails TaskProblem(int status, string errorCode, string detail)
    {
        var problem = new ProblemDetails
        {
            Status = status,
            Title = "Could not create the task",
            Detail = detail,
            Instance = HttpContext.Request.Path
        };
        problem.Extensions["errorCode"] = errorCode;

        return problem;
    }
}