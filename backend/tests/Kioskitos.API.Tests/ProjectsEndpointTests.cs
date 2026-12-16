using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Kioskitos.Application.Projects;
using Kioskitos.Application.StageNames;
using Kioskitos.Application.Tags;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Auth;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Kioskitos.API.Tests;

public sealed class ProjectsEndpointTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    private readonly User _user = new("google-sub", "user@example.com", "Test User");
    private readonly User _otherUser = new("other-sub", "other@example.com", "Other User");
    private readonly Guid _clientId = Guid.NewGuid();
    private readonly Guid _otherClientId = Guid.NewGuid();

    private readonly InMemoryProjectRepository _projects = new();
    private InMemoryTagRepository _tags = new();
    private InMemoryStageNameRepository _stageNames = new();

    public static TheoryData<string, string> ProtectedRoutes => new()
    {
        { "POST", "/api/projects" },
        { "GET", "/api/projects" },
        { "GET", $"/api/projects/{Guid.NewGuid()}" },
        { "PUT", $"/api/projects/{Guid.NewGuid()}" },
        { "PATCH", $"/api/projects/{Guid.NewGuid()}/status" },
        { "GET", $"/api/clients/{Guid.NewGuid()}/projects" },
        { "GET", "/api/tags" },
        { "GET", "/api/stage-names" },
        { "POST", $"/api/projects/{Guid.NewGuid()}/stages" },
        { "PUT", $"/api/projects/{Guid.NewGuid()}/stages/{Guid.NewGuid()}" },
        { "DELETE", $"/api/projects/{Guid.NewGuid()}/stages/{Guid.NewGuid()}" }
    };

    [Theory]
    [MemberData(nameof(ProtectedRoutes))]
    public async Task Endpoints_WithoutJwt_ReturnUnauthorized(string method, string route)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), route)
        {
            Content = method is "POST" or "PUT" or "PATCH" ? JsonContent.Create(new { name = "Website" }) : null
        };

        var response = await factory.CreateClient().SendAsync(request);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Create_ReturnsCreatedWithLocationTagsAndStatusAsText()
    {
        _tags = new InMemoryTagRepository(new Tag(_user.Id, "Branding"));
        var client = CreateClient(_user);

        var response = await client.PostAsJsonAsync("/api/projects", new
        {
            clientId = _clientId,
            name = "Website",
            description = "Corporate site",
            hasStages = false,
            dueDate = "2027-03-01",
            status = "InProgress",
            tags = new[] { "branding", "Web" }
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var saved = Assert.Single(_projects.Saved);
        Assert.Equal(_user.Id, saved.UserId);
        Assert.EndsWith($"/api/projects/{saved.Id}", response.Headers.Location!.ToString());

        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("InProgress", json.GetProperty("status").GetString());
        Assert.Equal("2027-03-01", json.GetProperty("dueDate").GetString());
        Assert.Equal(
            ["Branding", "Web"],
            json.GetProperty("tags").EnumerateArray().Select(t => t.GetProperty("name").GetString()));
        Assert.Single(_tags.Added);
    }

    [Fact]
    public async Task Create_WithoutStatus_DefaultsToPlanning()
    {
        var response = await CreateClient(_user).PostAsJsonAsync(
            "/api/projects", new { clientId = _clientId, name = "Website" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Planning", json.GetProperty("status").GetString());
        Assert.Empty(json.GetProperty("tags").EnumerateArray());
    }

    public static TheoryData<object, string> InvalidRequests => new()
    {
        { new { clientId = Guid.NewGuid() }, "Name" },
        { new { clientId = Guid.NewGuid(), name = "   " }, "Name" },
        { new { clientId = Guid.NewGuid(), name = new string('a', Project.NameMaxLength + 1) }, "Name" },
        { new { name = "Website" }, "ClientId" },
        { new { clientId = Guid.NewGuid(), name = "Website", scope = new string('a', Project.TextMaxLength + 1) }, "Scope" },
        { new { clientId = Guid.NewGuid(), name = "Website", status = "Unknown" }, "$.status" }
    };

    [Theory]
    [MemberData(nameof(InvalidRequests))]
    public async Task Create_WithInvalidData_ReturnsBadRequestAndSavesNothing(object body, string invalidField)
    {
        var response = await CreateClient(_user).PostAsJsonAsync("/api/projects", body);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Contains(invalidField, problem!.Errors.Keys);
        Assert.Empty(_projects.Saved);
    }

    [Fact]
    public async Task Create_WithTooLongTag_ReturnsBadRequest()
    {
        var response = await CreateClient(_user).PostAsJsonAsync("/api/projects", new
        {
            clientId = _clientId,
            name = "Website",
            tags = new[] { new string('a', Tag.NameMaxLength + 1) }
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("invalid_data", problem!.Extensions["errorCode"]?.ToString());
        Assert.Empty(_projects.Saved);
    }

    [Fact]
    public async Task Create_WithClientOfAnotherUser_ReturnsNotFound()
    {
        var response = await CreateClient(_user).PostAsJsonAsync(
            "/api/projects", new { clientId = _otherClientId, name = "Website" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("client_not_found", problem!.Extensions["errorCode"]?.ToString());
        Assert.Empty(_projects.Saved);
    }

    [Fact]
    public async Task GetById_ReturnsDetailOfOwnProject()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website");

        var response = await CreateClient(_user).GetAsync($"/api/projects/{project.Id}");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(project.Id, json.GetProperty("id").GetGuid());
        Assert.Equal(_clientId, json.GetProperty("clientId").GetGuid());
        Assert.Equal("Planning", json.GetProperty("status").GetString());
    }

    [Fact]
    public async Task GetById_OfAnotherUser_ReturnsNotFound()
    {
        var project = await SeedAsync(_otherUser.Id, _otherClientId, "Not mine");

        var response = await CreateClient(_user).GetAsync($"/api/projects/{project.Id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task ListByClient_ReturnsClientProjects()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website");

        var response = await CreateClient(_user).GetAsync($"/api/clients/{_clientId}/projects");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        var item = Assert.Single(json.EnumerateArray());
        Assert.Equal(project.Id, item.GetProperty("id").GetGuid());
        Assert.Equal("Planning", item.GetProperty("status").GetString());
    }

    [Fact]
    public async Task ListByClient_OfAnotherUser_ReturnsNotFound()
    {
        await SeedAsync(_otherUser.Id, _otherClientId, "Not mine");

        var response = await CreateClient(_user).GetAsync($"/api/clients/{_otherClientId}/projects");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task ListAll_ReturnsOnlyOwnProjectsWithClientName()
    {
        _projects.ClientNames[_clientId] = "Acme";
        _projects.ClientNames[_otherClientId] = "Foreign";
        var project = await SeedAsync(_user.Id, _clientId, "Website");
        await SeedAsync(_otherUser.Id, _otherClientId, "Not mine");

        var response = await CreateClient(_user).GetAsync("/api/projects");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        var item = Assert.Single(json.EnumerateArray());
        Assert.Equal(project.Id, item.GetProperty("id").GetGuid());
        Assert.Equal(_clientId, item.GetProperty("clientId").GetGuid());
        Assert.Equal("Acme", item.GetProperty("clientName").GetString());
        Assert.Equal("Planning", item.GetProperty("status").GetString());
    }

    [Fact]
    public async Task ListAll_WithoutProjects_ReturnsEmptyArray()
    {
        var response = await CreateClient(_user).GetAsync("/api/projects");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Empty(json.EnumerateArray());
    }

    [Fact]
    public async Task ListTags_ReturnsOnlyTagsOfAuthenticatedUser()
    {
        _tags = new InMemoryTagRepository(
            new Tag(_user.Id, "Web"),
            new Tag(_otherUser.Id, "Foreign"),
            new Tag(_user.Id, "Branding"));

        var tags = await CreateClient(_user).GetFromJsonAsync<List<TagDto>>("/api/tags");

        Assert.Equal(["Branding", "Web"], tags!.Select(t => t.Name));
    }

    [Fact]
    public async Task Create_WithStages_ReturnsThemInOrder()
    {
        _stageNames = new InMemoryStageNameRepository(new StageName(_user.Id, "Design"));

        var response = await CreateClient(_user).PostAsJsonAsync("/api/projects", new
        {
            clientId = _clientId,
            name = "Website",
            hasStages = true,
            stages = new object[]
            {
                new
                {
                    stageName = "design",
                    description = "Wireframes",
                    status = "InProgress",
                    estimatedHours = 12.5,
                    dueDate = "2027-03-01",
                    hasDeliverable = true
                },
                new { stageName = "Development" }
            }
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        var stages = json.GetProperty("stages").EnumerateArray().ToList();
        Assert.Equal(["Design", "Development"], stages.Select(s => s.GetProperty("name").GetString()));
        Assert.Equal(["InProgress", "Planning"], stages.Select(s => s.GetProperty("status").GetString()));
        Assert.Equal("Wireframes", stages[0].GetProperty("description").GetString());
        Assert.Equal(12.5m, stages[0].GetProperty("estimatedHours").GetDecimal());
        Assert.Equal("2027-03-01", stages[0].GetProperty("dueDate").GetString());
        Assert.True(stages[0].GetProperty("hasDeliverable").GetBoolean());
        Assert.False(stages[1].GetProperty("hasDeliverable").GetBoolean());
        Assert.Single(_stageNames.Added);
    }

    public static TheoryData<object, string> InvalidStageInProjectRequests => new()
    {
        { new object[] { new { description = "No type" } }, "Stages[0].StageName" },
        { new object[] { new { stageName = "Design", status = "Unknown" } }, "$.stages[0].status" },
        // The old shape (plain names) is not accepted anymore.
        { new[] { "Design" }, "$.stages[0]" }
    };

    [Theory]
    [MemberData(nameof(InvalidStageInProjectRequests))]
    public async Task Create_WithInvalidStage_ReturnsBadRequestAndSavesNothing(object stages, string invalidField)
    {
        var response = await CreateClient(_user).PostAsJsonAsync(
            "/api/projects", new { clientId = _clientId, name = "Website", hasStages = true, stages });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Contains(invalidField, problem!.Errors.Keys);
        Assert.Empty(_projects.Saved);
    }

    [Fact]
    public async Task Create_WithStageHoursOutOfRange_ReturnsInvalidData()
    {
        var response = await CreateClient(_user).PostAsJsonAsync("/api/projects", new
        {
            clientId = _clientId,
            name = "Website",
            hasStages = true,
            stages = new[] { new { stageName = "Design", estimatedHours = -1 } }
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("invalid_data", problem!.Extensions["errorCode"]?.ToString());
        Assert.Empty(_projects.Saved);
    }

    [Fact]
    public async Task Create_WithStagesButNoneSent_ReturnsBadRequest()
    {
        var response = await CreateClient(_user).PostAsJsonAsync(
            "/api/projects", new { clientId = _clientId, name = "Website", hasStages = true });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("invalid_data", problem!.Extensions["errorCode"]?.ToString());
        Assert.Empty(_projects.Saved);
    }

    [Fact]
    public async Task ListStageNames_ReturnsOnlyNamesOfAuthenticatedUser()
    {
        _stageNames = new InMemoryStageNameRepository(
            new StageName(_user.Id, "Development"),
            new StageName(_otherUser.Id, "Foreign"),
            new StageName(_user.Id, "Design"));

        var names = await CreateClient(_user).GetFromJsonAsync<List<StageNameDto>>("/api/stage-names");

        Assert.Equal(["Design", "Development"], names!.Select(n => n.Name));
    }

    [Fact]
    public async Task Update_ReturnsOkWithNewData()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website");

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/projects/{project.Id}", new
        {
            clientId = _clientId,
            name = "App",
            status = "InReview",
            tags = new[] { "Web" },
            version = 0
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("App", json.GetProperty("name").GetString());
        Assert.Equal("InReview", json.GetProperty("status").GetString());
        Assert.Equal("Web", Assert.Single(json.GetProperty("tags").EnumerateArray()).GetProperty("name").GetString());
        Assert.Equal(1, json.GetProperty("version").GetInt32());
    }

    [Fact]
    public async Task Update_WithStaleVersion_ReturnsConflictAndKeepsData()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website");
        project.ChangeStatus(ProjectStatus.Blocked); // saved from another tab: version 1

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/projects/{project.Id}",
            new { clientId = _clientId, name = "Stale", status = "Planning", version = 0 });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("project_changed", problem!.Extensions["errorCode"]?.ToString());
        Assert.Equal("Website", project.Name);
        Assert.Equal(ProjectStatus.Blocked, project.Status);
    }

    [Fact]
    public async Task Update_WithoutVersion_ReturnsBadRequest()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website");

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/projects/{project.Id}",
            new { clientId = _clientId, name = "App", status = "Planning" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("Website", project.Name);
    }

    [Fact]
    public async Task ChangeStatus_ReturnsOkChangingOnlyTheStatus()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website");
        // Saved from another tab after this page loaded the project.
        project.UpdateDetails(_clientId, "Renamed", "Newer", null, null, ProjectStatus.Planning, null);

        var response = await CreateClient(_user).PatchAsJsonAsync(
            $"/api/projects/{project.Id}/status", new { status = "Finished" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Finished", json.GetProperty("status").GetString());
        Assert.Equal("Renamed", json.GetProperty("name").GetString());
        Assert.Equal("Newer", json.GetProperty("description").GetString());
        Assert.Equal(2, json.GetProperty("version").GetInt32());
    }

    [Fact]
    public async Task ChangeStatus_OfAnotherUser_ReturnsNotFound()
    {
        var project = await SeedAsync(_otherUser.Id, _otherClientId, "Not mine");

        var response = await CreateClient(_user).PatchAsJsonAsync(
            $"/api/projects/{project.Id}/status", new { status = "Finished" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("project_not_found", problem!.Extensions["errorCode"]?.ToString());
        Assert.Equal(ProjectStatus.Planning, project.Status);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"status\":\"Unknown\"}")]
    public async Task ChangeStatus_WithMissingOrUnknownStatus_ReturnsBadRequest(string body)
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website");

        var response = await CreateClient(_user).PatchAsync(
            $"/api/projects/{project.Id}/status",
            new StringContent(body, System.Text.Encoding.UTF8, "application/json"));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(ProjectStatus.Planning, project.Status);
    }

    [Fact]
    public async Task Update_OfAnotherUser_ReturnsNotFound()
    {
        var project = await SeedAsync(_otherUser.Id, _otherClientId, "Not mine");

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/projects/{project.Id}",
            new { clientId = _clientId, name = "Hijacked", status = "Planning", version = 0 });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("project_not_found", problem!.Extensions["errorCode"]?.ToString());
        Assert.Equal("Not mine", project.Name);
    }

    [Fact]
    public async Task Update_ToClientOfAnotherUser_ReturnsNotFound()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website");

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/projects/{project.Id}",
            new { clientId = _otherClientId, name = "Website", status = "Planning", version = 0 });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("client_not_found", problem!.Extensions["errorCode"]?.ToString());
    }

    [Fact]
    public async Task Update_WithoutNameOrClient_ReturnsBadRequest()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website");
        var client = CreateClient(_user);

        var noName = await client.PutAsJsonAsync($"/api/projects/{project.Id}",
            new { clientId = _clientId, name = "", status = "Planning", version = 0 });
        var noClient = await client.PutAsJsonAsync($"/api/projects/{project.Id}",
            new { name = "Website", status = "Planning", version = 0 });

        Assert.Equal(HttpStatusCode.BadRequest, noName.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, noClient.StatusCode);
    }

    [Fact]
    public async Task AddStage_ReturnsCreatedStageWithDetailsAndStatusAsText()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);

        var response = await CreateClient(_user).PostAsJsonAsync($"/api/projects/{project.Id}/stages", new
        {
            stageName = "Design",
            description = "Wireframes",
            status = "InProgress",
            estimatedHours = 12.5,
            dueDate = "2027-03-01",
            hasDeliverable = true
        });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var stage = Assert.Single(project.Stages);
        Assert.Equal(2, _projects.SaveChangesCalls); // one for the seed, one for the stage

        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(stage.Id, json.GetProperty("id").GetGuid());
        Assert.Equal("Design", json.GetProperty("name").GetString());
        Assert.Equal(0, json.GetProperty("position").GetInt32());
        Assert.Equal("Wireframes", json.GetProperty("description").GetString());
        Assert.Equal("InProgress", json.GetProperty("status").GetString());
        Assert.Equal(12.5m, json.GetProperty("estimatedHours").GetDecimal());
        Assert.Equal("2027-03-01", json.GetProperty("dueDate").GetString());
        Assert.True(json.GetProperty("hasDeliverable").GetBoolean());
        Assert.Single(_stageNames.Added);
    }

    [Fact]
    public async Task AddStage_WithOnlyStageName_DefaultsToPlanningWithEmptyDetails()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);

        var response = await CreateClient(_user).PostAsJsonAsync(
            $"/api/projects/{project.Id}/stages", new { stageName = "Design" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Planning", json.GetProperty("status").GetString());
        Assert.Equal(JsonValueKind.Null, json.GetProperty("description").ValueKind);
        Assert.Equal(JsonValueKind.Null, json.GetProperty("estimatedHours").ValueKind);
        Assert.Equal(JsonValueKind.Null, json.GetProperty("dueDate").ValueKind);
        Assert.False(json.GetProperty("hasDeliverable").GetBoolean());
    }

    public static TheoryData<object, string> InvalidStageRequests => new()
    {
        { new { description = "No type" }, "StageName" },
        { new { stageName = new string('a', StageName.NameMaxLength + 1) }, "StageName" },
        { new { stageName = "Design", description = new string('a', Stage.DescriptionMaxLength + 1) }, "Description" },
        { new { stageName = "Design", status = "Unknown" }, "$.status" },
        { new { stageName = "Design", estimatedHours = "many" }, "$.estimatedHours" }
    };

    [Theory]
    [MemberData(nameof(InvalidStageRequests))]
    public async Task AddStage_WithInvalidData_ReturnsBadRequestAndAddsNothing(object body, string invalidField)
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);

        var response = await CreateClient(_user).PostAsJsonAsync($"/api/projects/{project.Id}/stages", body);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Contains(invalidField, problem!.Errors.Keys);
        Assert.Empty(project.Stages);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(1_000_000)]
    public async Task AddStage_WithEstimatedHoursOutOfRange_ReturnsInvalidData(double hours)
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);

        var response = await CreateClient(_user).PostAsJsonAsync(
            $"/api/projects/{project.Id}/stages", new { stageName = "Design", estimatedHours = hours });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("invalid_data", problem!.Extensions["errorCode"]?.ToString());
        Assert.Empty(project.Stages);
    }

    [Fact]
    public async Task AddStage_ToProjectOfAnotherUser_ReturnsNotFound()
    {
        var foreign = await SeedAsync(_otherUser.Id, _otherClientId, "Foreign", hasStages: true);

        var response = await CreateClient(_user).PostAsJsonAsync(
            $"/api/projects/{foreign.Id}/stages", new { stageName = "Design" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("project_not_found", problem!.Extensions["errorCode"]?.ToString());
        Assert.Empty(foreign.Stages);
    }

    [Fact]
    public async Task AddStage_ToProjectWithoutStages_ReturnsConflict()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: false);

        var response = await CreateClient(_user).PostAsJsonAsync(
            $"/api/projects/{project.Id}/stages", new { stageName = "Design" });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("project_without_stages", problem!.Extensions["errorCode"]?.ToString());
        Assert.True(Assert.Single(project.Stages).IsGeneric);
    }

    [Fact]
    public async Task AddStage_WithTypeAlreadyInProject_ReturnsConflict()
    {
        var design = new StageName(_user.Id, "Design");
        _stageNames = new InMemoryStageNameRepository(design);
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);
        project.AddStage(design);

        var response = await CreateClient(_user).PostAsJsonAsync(
            $"/api/projects/{project.Id}/stages", new { stageName = "design" });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("stage_already_exists", problem!.Extensions["errorCode"]?.ToString());
        Assert.Single(project.Stages);
    }

    [Fact]
    public async Task UpdateStage_ReturnsOkWithNewTypeAndDetailsKeepingPosition()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);
        project.AddStage(new StageName(_user.Id, "Research"));
        var stage = project.AddStage(new StageName(_user.Id, "Design"), new StageDetails("Old"));
        _projects.TaskCounts[stage.Id] = 3;

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/projects/{project.Id}/stages/{stage.Id}", new
        {
            stageName = "Testing",
            description = "QA round",
            status = "InReview",
            estimatedHours = 8.25,
            dueDate = "2027-04-15",
            hasDeliverable = true
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(stage.Id, json.GetProperty("id").GetGuid());
        Assert.Equal("Testing", json.GetProperty("name").GetString());
        Assert.Equal(1, json.GetProperty("position").GetInt32());
        Assert.Equal("QA round", json.GetProperty("description").GetString());
        Assert.Equal("InReview", json.GetProperty("status").GetString());
        Assert.Equal(8.25m, json.GetProperty("estimatedHours").GetDecimal());
        Assert.Equal("2027-04-15", json.GetProperty("dueDate").GetString());
        Assert.True(json.GetProperty("hasDeliverable").GetBoolean());
        Assert.Equal(3, json.GetProperty("taskCount").GetInt32());
        Assert.Single(_stageNames.Added);
    }

    [Theory]
    [MemberData(nameof(InvalidStageRequests))]
    public async Task UpdateStage_WithInvalidData_ReturnsBadRequestAndChangesNothing(object body, string invalidField)
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);
        var stage = project.AddStage(new StageName(_user.Id, "Design"), new StageDetails("Old"));

        var response = await CreateClient(_user).PutAsJsonAsync($"/api/projects/{project.Id}/stages/{stage.Id}", body);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.Contains(invalidField, problem!.Errors.Keys);
        Assert.Equal("Old", stage.Description);
        Assert.Null(stage.UpdatedAt);
    }

    [Fact]
    public async Task UpdateStage_WithEstimatedHoursOutOfRange_ReturnsInvalidData()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);
        var stage = project.AddStage(new StageName(_user.Id, "Design"));

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{project.Id}/stages/{stage.Id}", new { stageName = "Design", estimatedHours = -1 });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("invalid_data", problem!.Extensions["errorCode"]?.ToString());
        Assert.Null(stage.UpdatedAt);
    }

    [Fact]
    public async Task UpdateStage_OfProjectOfAnotherUser_ReturnsNotFound()
    {
        var foreign = await SeedAsync(_otherUser.Id, _otherClientId, "Foreign", hasStages: true);
        var stage = foreign.AddStage(new StageName(_otherUser.Id, "Design"));

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{foreign.Id}/stages/{stage.Id}", new { stageName = "Hacked" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("project_not_found", problem!.Extensions["errorCode"]?.ToString());
        Assert.Equal("Design", stage.StageName!.Name);
    }

    [Fact]
    public async Task UpdateStage_NotInTheProject_ReturnsNotFound()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{project.Id}/stages/{Guid.NewGuid()}", new { stageName = "Design" });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("stage_not_found", problem!.Extensions["errorCode"]?.ToString());
    }

    [Fact]
    public async Task UpdateStage_GenericStage_ReturnsConflict()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: false);
        var generic = Assert.Single(project.Stages);

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{project.Id}/stages/{generic.Id}", new { stageName = "Design" });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("generic_stage", problem!.Extensions["errorCode"]?.ToString());
        Assert.Null(generic.StageNameId);
    }

    [Fact]
    public async Task UpdateStage_ToTypeOfAnotherStage_ReturnsConflict()
    {
        var design = new StageName(_user.Id, "Design");
        _stageNames = new InMemoryStageNameRepository(design);
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);
        project.AddStage(design);
        var stage = project.AddStage(new StageName(_user.Id, "Development"));

        var response = await CreateClient(_user).PutAsJsonAsync(
            $"/api/projects/{project.Id}/stages/{stage.Id}", new { stageName = "design" });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("stage_already_exists", problem!.Extensions["errorCode"]?.ToString());
        Assert.Equal("Development", stage.StageName!.Name);
    }

    [Fact]
    public async Task DeleteStage_ReturnsNoContentAndRenumbersTheRest()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);
        var design = project.AddStage(new StageName(_user.Id, "Design"));
        var testing = project.AddStage(new StageName(_user.Id, "Testing"));

        var response = await CreateClient(_user).DeleteAsync($"/api/projects/{project.Id}/stages/{design.Id}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Same(testing, Assert.Single(project.Stages));
        Assert.Equal(0, testing.Position);
    }

    [Fact]
    public async Task DeleteStage_OfProjectOfAnotherUser_ReturnsNotFound()
    {
        var foreign = await SeedAsync(_otherUser.Id, _otherClientId, "Foreign", hasStages: true);
        var stage = foreign.AddStage(new StageName(_otherUser.Id, "Design"));

        var response = await CreateClient(_user).DeleteAsync($"/api/projects/{foreign.Id}/stages/{stage.Id}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("project_not_found", problem!.Extensions["errorCode"]?.ToString());
        Assert.Same(stage, Assert.Single(foreign.Stages));
    }

    [Fact]
    public async Task DeleteStage_NotInTheProject_ReturnsNotFound()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: true);

        var response = await CreateClient(_user).DeleteAsync($"/api/projects/{project.Id}/stages/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("stage_not_found", problem!.Extensions["errorCode"]?.ToString());
    }

    [Fact]
    public async Task DeleteStage_GenericStage_ReturnsConflict()
    {
        var project = await SeedAsync(_user.Id, _clientId, "Website", hasStages: false);
        var generic = Assert.Single(project.Stages);

        var response = await CreateClient(_user).DeleteAsync($"/api/projects/{project.Id}/stages/{generic.Id}");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal("generic_stage", problem!.Extensions["errorCode"]?.ToString());
        Assert.Same(generic, Assert.Single(project.Stages));
    }

    private async Task<Project> SeedAsync(Guid userId, Guid clientId, string name, bool hasStages = false)
    {
        var project = new Project(userId, clientId, name, null, null, null, hasStages, null);
        await _projects.AddAsync(project, CancellationToken.None);
        await _projects.SaveChangesAsync(CancellationToken.None);
        return project;
    }

    private HttpClient CreateClient(User authenticatedUser)
    {
        var ownership = new FakeClientOwnershipChecker(
            (_clientId, _user.Id), (_otherClientId, _otherUser.Id));

        var client = factory
            .WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<IProjectRepository>(_projects);
                services.AddSingleton<ITagRepository>(_tags);
                services.AddSingleton<IStageNameRepository>(_stageNames);
                services.AddSingleton<IClientOwnershipChecker>(ownership);
            }))
            .CreateClient();
        client.DefaultRequestHeaders.Authorization = Bearer(authenticatedUser);
        return client;
    }

    private AuthenticationHeaderValue Bearer(User user)
    {
        var jwtOptions = factory.Services.GetRequiredService<IOptions<JwtOptions>>();
        return new AuthenticationHeaderValue("Bearer", new JwtTokenGenerator(jwtOptions).Generate(user));
    }
}
