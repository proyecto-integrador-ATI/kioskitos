using Kioskitos.API.Contracts;
using Kioskitos.Application.Events;
using Kioskitos.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Kioskitos.API.Controllers;

[ApiController]
[Authorize]
[Route("api/events")]
public sealed class EventsController(
    CreateEventService createService,
    EventQueryService queryService,
    SyncEventService syncService,
    UpdateEventService updateService) : ControllerBase
{
    /// <summary>
    /// The user's events, ordered by start. Optional filters: a date range (events that overlap
    /// [from, to)), an entity (linkType + linkId, including the entities below it) and a limit.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<EventDto>>> List(
        [FromQuery] DateTimeOffset? from,
        [FromQuery] DateTimeOffset? to,
        [FromQuery] EventLinkType? linkType,
        [FromQuery] Guid? linkId,
        [FromQuery] int? limit,
        CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        // The link travels as two parameters: both or neither.
        if ((linkType is null) != (linkId is null))
        {
            return BadRequest(InvalidQueryProblem());
        }

        var link = linkType is { } type && linkId is { } id ? new EventLink(type, id) : (EventLink?)null;
        var result = await queryService.ListAsync(userId, new EventListQuery(from, to, link, limit), ct);

        return result.Error switch
        {
            null => Ok(result.Events),
            EventListError.LinkNotFound => NotFound(EventProblem(
                StatusCodes.Status404NotFound,
                "link_not_found",
                "The client, project, stage or task does not exist.",
                "Could not list the events")),
            _ => BadRequest(InvalidQueryProblem())
        };
    }

    [HttpGet("{eventId:guid}")]
    public async Task<ActionResult<EventDto>> GetById(Guid eventId, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var calendarEvent = await queryService.GetByIdAsync(userId, eventId, ct);
        return calendarEvent is null ? NotFound() : Ok(calendarEvent);
    }

    /// <summary>
    /// Creates the event and tries to create it in Google Calendar. When Google cannot be used the
    /// event is still created (201) with SyncStatus "Pending" and the reason in SyncError.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<EventDto>> Create(CreateEventRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var command = new CreateEventCommand(
            request.Title,
            request.Description,
            request.StartsAt!.Value,
            request.EndsAt,
            request.IsAllDay,
            request.Link is { } link ? new EventLink(link.Type!.Value, link.Id!.Value) : null);

        var result = await createService.CreateAsync(userId, command, ct);

        if (result.Succeeded)
        {
            return CreatedAtAction(nameof(GetById), new { eventId = result.Event!.Id }, result.Event);
        }

        return result.Error switch
        {
            CreateEventError.LinkNotFound => NotFound(EventProblem(
                StatusCodes.Status404NotFound,
                "link_not_found",
                "The linked client, project, stage or task does not exist.")),
            CreateEventError.InvalidDates => BadRequest(EventProblem(
                StatusCodes.Status400BadRequest,
                "invalid_dates",
                "The event must end after it starts. All-day events take dates at 00:00 UTC.")),
            _ => BadRequest(EventProblem(
                StatusCodes.Status400BadRequest,
                "invalid_data",
                "The event data is invalid. Check the title, the description and the link."))
        };
    }

    /// <summary>
    /// Replaces the event's data (a missing link removes it) and updates it in Google Calendar, or
    /// creates it there if it was not yet. When Google cannot be used the change is still saved (200)
    /// and the event comes back with SyncStatus "Pending" and the reason in SyncError.
    /// </summary>
    [HttpPut("{eventId:guid}")]
    public async Task<ActionResult<EventDto>> Update(Guid eventId, UpdateEventRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var command = new UpdateEventCommand(
            request.Title,
            request.Description,
            request.StartsAt!.Value,
            request.EndsAt,
            request.IsAllDay,
            request.IsDone,
            request.Link is { } link ? new EventLink(link.Type!.Value, link.Id!.Value) : null);

        var result = await updateService.UpdateAsync(userId, eventId, command, ct);
        return UpdateResponse(result);
    }

    /// <summary>Marks the event as done or not, without the rest of its data. Google Calendar is not changed.</summary>
    [HttpPatch("{eventId:guid}/done")]
    public async Task<ActionResult<EventDto>> SetDone(Guid eventId, SetEventDoneRequest request, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await updateService.SetDoneAsync(userId, eventId, request.IsDone!.Value, ct);
        return UpdateResponse(result);
    }

    /// <summary>Retries a pending event in Google Calendar. Returns the event with its new sync status.</summary>
    [HttpPost("{eventId:guid}/sync")]
    public async Task<ActionResult<EventDto>> Sync(Guid eventId, CancellationToken ct)
    {
        if (!User.TryGetUserId(out var userId))
        {
            return Unauthorized();
        }

        var result = await syncService.SyncAsync(userId, eventId, ct);

        return result.Succeeded
            ? Ok(result.Event)
            : NotFound(EventProblem(
                StatusCodes.Status404NotFound,
                "event_not_found",
                "The event does not exist.",
                "Could not sync the event"));
    }

    private ActionResult<EventDto> UpdateResponse(UpdateEventResult result)
    {
        const string title = "Could not update the event";

        return result.Error switch
        {
            null => Ok(result.Event),
            UpdateEventError.EventNotFound => NotFound(EventProblem(
                StatusCodes.Status404NotFound,
                "event_not_found",
                "The event does not exist.",
                title)),
            UpdateEventError.LinkNotFound => NotFound(EventProblem(
                StatusCodes.Status404NotFound,
                "link_not_found",
                "The linked client, project, stage or task does not exist.",
                title)),
            UpdateEventError.Conflict => Conflict(EventProblem(
                StatusCodes.Status409Conflict,
                "event_changed",
                "The event changed while it was being edited. Reload it and try again.",
                title)),
            UpdateEventError.InvalidDates => BadRequest(EventProblem(
                StatusCodes.Status400BadRequest,
                "invalid_dates",
                "The event must end after it starts. All-day events take dates at 00:00 UTC.",
                title)),
            _ => BadRequest(EventProblem(
                StatusCodes.Status400BadRequest,
                "invalid_data",
                "The event data is invalid. Check the title, the description and the link.",
                title))
        };
    }

    private ProblemDetails InvalidQueryProblem() => EventProblem(
        StatusCodes.Status400BadRequest,
        "invalid_query",
        $"Check the filters: from must be before to, linkType and linkId go together and limit is between 1 and {EventQueryService.MaxLimit}.",
        "Could not list the events");

    private ProblemDetails EventProblem(
        int status, string errorCode, string detail, string title = "Could not create the event")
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
