using Kioskitos.Application.ProjectProgress;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Kioskitos.API.Controllers;

[ApiController]
[Authorize]
[Route("api/projects/{projectId:guid}/summary")]
public sealed class ProjectSummaryController(ProjectProgressService progressService) : ControllerBase
{
    /// <summary>Task and stage progress of the project, and its pending tasks with the closest due dates.</summary>
    [HttpGet]
    public async Task<ActionResult<ProjectProgressDto>> Get(Guid projectId, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var progress = await progressService.GetAsync(userId, projectId, ct);
        return progress is null ? NotFound() : Ok(progress);
    }
}
