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
    UpdateProjectService updateService,
    ProjectQueryService queryService,
    AddStageService addStageService,
    UpdateStageService updateStageService,
    DeleteStageService deleteStageService) : ControllerBase
{
    private const string CreateProjectTitle = "Could not create the project";
    private const string UpdateProjectTitle = "Could not update the project";
    private const string AddStageTitle = "Could not add the stage";
    private const string UpdateStageTitle = "Could not update the stage";
    private const string DeleteStageTitle = "Could not delete the stage";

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
            request.Stages?.Select(s => s.ToInput()).ToList() ?? []);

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
    public async Task<ActionResult<StageDto>> AddStage(Guid id, StageRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await addStageService.AddAsync(userId, new AddStageCommand(id, request.ToInput()), ct);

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

    [HttpPut("{id:guid}/stages/{stageId:guid}")]
    public async Task<ActionResult<StageDto>> UpdateStage(
        Guid id, Guid stageId, StageRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await updateStageService.UpdateAsync(
            userId, new UpdateStageCommand(id, stageId, request.ToInput()), ct);

        if (result.Succeeded)
        {
            return Ok(result.Stage);
        }

        return result.Error switch
        {
            UpdateStageError.ProjectNotFound => NotFound(ProjectProblem(
                StatusCodes.Status404NotFound,
                UpdateStageTitle,
                "project_not_found",
                "The project does not exist.")),
            UpdateStageError.StageNotFound => NotFound(ProjectProblem(
                StatusCodes.Status404NotFound,
                UpdateStageTitle,
                "stage_not_found",
                "The stage does not exist in the project.")),
            UpdateStageError.GenericStage => Conflict(ProjectProblem(
                StatusCodes.Status409Conflict,
                UpdateStageTitle,
                "generic_stage",
                "The generic stage of a project without stages cannot be edited.")),
            UpdateStageError.StageAlreadyExists => Conflict(ProjectProblem(
                StatusCodes.Status409Conflict,
                UpdateStageTitle,
                "stage_already_exists",
                "The project already has another stage of that type.")),
            _ => BadRequest(ProjectProblem(
                StatusCodes.Status400BadRequest,
                UpdateStageTitle,
                "invalid_data",
                "The stage data is invalid. Check the stage type, the description length, the status and the estimated hours."))
        };
    }

    [HttpDelete("{id:guid}/stages/{stageId:guid}")]
    public async Task<IActionResult> DeleteStage(Guid id, Guid stageId, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await deleteStageService.DeleteAsync(userId, id, stageId, ct);

        return result.Error switch
        {
            null => NoContent(),
            DeleteStageError.ProjectNotFound => NotFound(ProjectProblem(
                StatusCodes.Status404NotFound,
                DeleteStageTitle,
                "project_not_found",
                "The project does not exist.")),
            DeleteStageError.StageNotFound => NotFound(ProjectProblem(
                StatusCodes.Status404NotFound,
                DeleteStageTitle,
                "stage_not_found",
                "The stage does not exist in the project.")),
            _ => Conflict(ProjectProblem(
                StatusCodes.Status409Conflict,
                DeleteStageTitle,
                "generic_stage",
                "The generic stage of a project without stages cannot be deleted."))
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

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<ProjectDto>> Update(Guid id, UpdateProjectRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var command = new UpdateProjectCommand(
            request.ClientId!.Value,
            request.Name,
            request.Description,
            request.Objectives,
            request.Scope,
            request.Status!.Value,
            request.DueDate,
            request.Tags ?? [],
            request.Version!.Value);

        var result = await updateService.UpdateAsync(userId, id, command, ct);
        return UpdateResponse(result);
    }

    [HttpPatch("{id:guid}/status")]
    public async Task<ActionResult<ProjectDto>> ChangeStatus(
        Guid id, ChangeProjectStatusRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await updateService.ChangeStatusAsync(userId, id, request.Status!.Value, ct);
        return UpdateResponse(result);
    }

    private ActionResult<ProjectDto> UpdateResponse(UpdateProjectResult result)
    {
        if (result.Succeeded)
        {
            return Ok(result.Project);
        }

        return result.Error switch
        {
            UpdateProjectError.ProjectChanged => Conflict(ProjectProblem(
                StatusCodes.Status409Conflict,
                UpdateProjectTitle,
                "project_changed",
                "The project was saved by someone else since it was read. Reload it and try again.")),
            UpdateProjectError.NotFound => NotFound(ProjectProblem(
                StatusCodes.Status404NotFound,
                UpdateProjectTitle,
                "project_not_found",
                "The project does not exist.")),
            UpdateProjectError.ClientNotFound => NotFound(ProjectProblem(
                StatusCodes.Status404NotFound,
                UpdateProjectTitle,
                "client_not_found",
                "The client does not exist.")),
            _ => BadRequest(ProjectProblem(
                StatusCodes.Status400BadRequest,
                UpdateProjectTitle,
                "invalid_data",
                "The project data is invalid. Check the name, the client, the text lengths, the status and the tags."))
        };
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
