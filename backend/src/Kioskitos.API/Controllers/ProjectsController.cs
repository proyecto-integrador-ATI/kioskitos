using Kioskitos.API.Contracts;
using Kioskitos.Application.Projects;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Kioskitos.API.Controllers;

[ApiController]
[Authorize]
[Route("api/projects")]
public sealed class ProjectsController(
    CreateProjectService createService,
    ProjectQueryService queryService,
    AddStageService addStageService) : ControllerBase
{
    private const string CreateProjectTitle = "Could not create the project";
    private const string AddStageTitle = "Could not add the stage";

    [HttpPost]
    public async Task<ActionResult<ProjectDto>> Create(CreateProjectRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var command = new CreateProjectCommand(
            request.ClientId!.Value,
            request.Name,
            request.Description,
            request.Objectives,
            request.Scope,
            request.HasStages,
            request.DueDate,
            request.Status,
            request.Tags ?? [],
            request.Stages ?? []);

        var result = await createService.CreateAsync(userId, command, ct);

        if (result.Succeeded)
        {
            return CreatedAtAction(nameof(GetById), new { id = result.Project!.Id }, result.Project);
        }

        return result.Error switch
        {
            CreateProjectError.ClientNotFound => NotFound(ProjectProblem(
                StatusCodes.Status404NotFound,
                CreateProjectTitle,
                "client_not_found",
                "The client does not exist.")),
            _ => BadRequest(ProjectProblem(
                StatusCodes.Status400BadRequest,
                CreateProjectTitle,
                "invalid_data",
                "The project data is invalid. Check the name, the text lengths, the status, the tags and the stages."))
        };
    }

    [HttpPost("{id:guid}/stages")]
    public async Task<ActionResult<StageDto>> AddStage(Guid id, AddStageRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var command = new AddStageCommand(
            id,
            request.StageName,
            request.Description,
            request.Status,
            request.EstimatedHours,
            request.DueDate,
            request.HasDeliverable);

        var result = await addStageService.AddAsync(userId, command, ct);

        if (result.Succeeded)
        {
            // No Location header: stages have no endpoint of their own yet; they are read with the project.
            return StatusCode(StatusCodes.Status201Created, result.Stage);
        }

        return result.Error switch
        {
            AddStageError.ProjectNotFound => NotFound(ProjectProblem(
                StatusCodes.Status404NotFound,
                AddStageTitle,
                "project_not_found",
                "The project does not exist.")),
            AddStageError.ProjectWithoutStages => Conflict(ProjectProblem(
                StatusCodes.Status409Conflict,
                AddStageTitle,
                "project_without_stages",
                "The project is not organized in stages.")),
            AddStageError.StageAlreadyExists => Conflict(ProjectProblem(
                StatusCodes.Status409Conflict,
                AddStageTitle,
                "stage_already_exists",
                "The project already has a stage of that type.")),
            _ => BadRequest(ProjectProblem(
                StatusCodes.Status400BadRequest,
                AddStageTitle,
                "invalid_data",
                "The stage data is invalid. Check the stage type, the description length, the status and the estimated hours."))
        };
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ProjectListItemDto>>> List(CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        return Ok(await queryService.ListAllAsync(userId, ct));
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ProjectDto>> GetById(Guid id, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var project = await queryService.GetByIdAsync(userId, id, ct);
        return project is null ? NotFound() : Ok(project);
    }

    private ProblemDetails ProjectProblem(int status, string title, string errorCode, string detail)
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
