using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Kioskitos.Application.Projects;
using Kioskitos.Application.StageNames;
using Kioskitos.Application.Tags;
using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Auth;
using Kioskitos.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace Kioskitos.API.Tests;

/// <summary>End-to-end tests against the real database (EF configuration, repositories and FKs).</summary>
public sealed class ProjectsDatabaseTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    [RequiresDatabaseFact]
    public async Task CreateAndRead_PersistsProjectWithGenericStageAndReusedTags()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "projects-db@example.com", "Db User");
        var otherUser = new User($"sub-{Guid.NewGuid()}", "projects-other@example.com", "Other");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var foreignClient = new Client(otherUser.Id, "Foreign", null, null);
        foreignClient.AddContact("Bob", "bob@foreign.com", "099654321");
        var existingTag = new Tag(user.Id, "Branding");

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.AddRange(user, otherUser);
            db.Clients.AddRange(client, foreignClient);
            db.Tags.Add(existingTag);
            await db.SaveChangesAsync();
        }

        try
        {
            var http = factory.CreateClient();
            http.DefaultRequestHeaders.Authorization = Bearer(user);

            var response = await http.PostAsJsonAsync("/api/projects", new
            {
                clientId = client.Id,
                name = "Website",
                dueDate = "2027-03-01",
                status = "InProgress",
                tags = new[] { "branding", "Web" }
            });
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            var projectId = (await response.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("id").GetGuid();

            // Detail and list read back from the database.
            var detail = await http.GetFromJsonAsync<JsonElement>($"/api/projects/{projectId}");
            Assert.Equal("InProgress", detail.GetProperty("status").GetString());
            Assert.Equal("2027-03-01", detail.GetProperty("dueDate").GetString());
            Assert.Equal(
                ["Branding", "Web"],
                detail.GetProperty("tags").EnumerateArray().Select(t => t.GetProperty("name").GetString()));

            var list = await http.GetFromJsonAsync<JsonElement>($"/api/clients/{client.Id}/projects");
            Assert.Equal(projectId, Assert.Single(list.EnumerateArray()).GetProperty("id").GetGuid());
            Assert.Empty(detail.GetProperty("stages").EnumerateArray()); // the generic stage is hidden

            var tags = await http.GetFromJsonAsync<JsonElement>("/api/tags");
            Assert.Equal(2, tags.GetArrayLength());

            // A project with stages stores them in order, with their details, and reuses the user's stage names.
            var withStages = await http.PostAsJsonAsync("/api/projects", new
            {
                clientId = client.Id,
                name = "App",
                hasStages = true,
                stages = new object[]
                {
                    new { stageName = "Design", estimatedHours = 6.75, dueDate = "2027-02-01", hasDeliverable = true },
                    new { stageName = "Development" }
                }
            });
            Assert.Equal(HttpStatusCode.Created, withStages.StatusCode);
            var withStagesId = (await withStages.Content.ReadFromJsonAsync<JsonElement>())
                .GetProperty("id").GetGuid();
            var withStagesDetail = await http.GetFromJsonAsync<JsonElement>($"/api/projects/{withStagesId}");
            var storedStages = withStagesDetail.GetProperty("stages").EnumerateArray().ToList();
            Assert.Equal(["Design", "Development"], storedStages.Select(s => s.GetProperty("name").GetString()));
            Assert.Equal(6.75m, storedStages[0].GetProperty("estimatedHours").GetDecimal());
            Assert.Equal("2027-02-01", storedStages[0].GetProperty("dueDate").GetString());
            Assert.True(storedStages[0].GetProperty("hasDeliverable").GetBoolean());
            Assert.False(storedStages[1].GetProperty("hasDeliverable").GetBoolean());

            var again = await http.PostAsJsonAsync("/api/projects", new
            {
                clientId = client.Id,
                name = "App 2",
                hasStages = true,
                stages = new[] { new { stageName = "design" } }
            });
            Assert.Equal(HttpStatusCode.Created, again.StatusCode);
            var stageNames = await http.GetFromJsonAsync<JsonElement>("/api/stage-names");
            Assert.Equal(2, stageNames.GetArrayLength());

            // The real ownership checker rejects another user's client.
            var foreign = await http.PostAsJsonAsync(
                "/api/projects", new { clientId = foreignClient.Id, name = "Nope" });
            Assert.Equal(HttpStatusCode.NotFound, foreign.StatusCode);
            Assert.Equal(
                HttpStatusCode.NotFound,
                (await http.GetAsync($"/api/clients/{foreignClient.Id}/projects")).StatusCode);

            using var verifyScope = factory.Services.CreateScope();
            var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();

            var stage = await verifyDb.Stages.AsNoTracking().SingleAsync(s => s.ProjectId == projectId);
            Assert.True(stage.IsGeneric);

            // "branding" reused the existing tag instead of creating a duplicate.
            var userTags = await verifyDb.Tags.AsNoTracking().Where(t => t.UserId == user.Id).ToListAsync();
            Assert.Equal(2, userTags.Count);
            Assert.Contains(userTags, t => t.Id == existingTag.Id);
        }
        finally
        {
            // Deleting the users cascades to clients, projects, stages and tags.
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id || u.Id == otherUser.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task ListByUser_ReturnsOwnProjectsAcrossClientsWithClientNameAndTags()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "projects-list@example.com", "List User");
        var otherUser = new User($"sub-{Guid.NewGuid()}", "projects-list-other@example.com", "Other");
        var acme = new Client(user.Id, "Acme", null, null);
        acme.AddContact("Ana", "ana@acme.com", "099123456");
        var globex = new Client(user.Id, "Globex", null, null);
        globex.AddContact("Gus", "gus@globex.com", "099111222");
        var foreignClient = new Client(otherUser.Id, "Foreign", null, null);
        foreignClient.AddContact("Bob", "bob@foreign.com", "099654321");

        var website = new Project(user.Id, acme.Id, "Website", null, null, null, false, null);
        website.AddTag(new Tag(user.Id, "web"));
        website.AddTag(new Tag(user.Id, "Branding"));
        var app = new Project(user.Id, globex.Id, "App", null, null, null, false, null);
        var foreignProject = new Project(otherUser.Id, foreignClient.Id, "Nope", null, null, null, false, null);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.AddRange(user, otherUser);
            db.Clients.AddRange(acme, globex, foreignClient);
            db.Projects.AddRange(website, app, foreignProject);
            await db.SaveChangesAsync();
        }

        try
        {
            using var scope = factory.Services.CreateScope();
            var repository = new ProjectRepository(scope.ServiceProvider.GetRequiredService<AppDbContext>());

            var items = await repository.ListByUserAsync(user.Id, CancellationToken.None);

            Assert.Equal(2, items.Count);
            var websiteItem = Assert.Single(items, i => i.Project.Id == website.Id);
            Assert.Equal("Acme", websiteItem.ClientName);
            Assert.Equal(
                ["Branding", "web"],
                websiteItem.Project.Tags.Select(pt => pt.Tag.Name).Order(StringComparer.OrdinalIgnoreCase));
            Assert.Equal("Globex", Assert.Single(items, i => i.Project.Id == app.Id).ClientName);
        }
        finally
        {
            // Deleting the users cascades to clients, projects, stages and tags.
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id || u.Id == otherUser.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task TrySaveChanges_ReturnsFalse_WhenTheSameTagNameAlreadyExistsIgnoringCase()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "projects-conflict@example.com", "Conflict User");

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Tags.Add(new Tag(user.Id, "Web"));
            await db.SaveChangesAsync();
        }

        try
        {
            // Simulates a request that did not find "WEB" and tries to insert it
            // after another request already saved "Web".
            using var scope = factory.Services.CreateScope();
            var tags = scope.ServiceProvider.GetRequiredService<ITagRepository>();
            var projects = scope.ServiceProvider.GetRequiredService<IProjectRepository>();

            await tags.AddAsync(new Tag(user.Id, "WEB"), CancellationToken.None);

            Assert.False(await projects.TrySaveChangesAsync(CancellationToken.None));

            // The lookup by name ignores case too.
            var found = await tags.FindByNamesAsync(user.Id, ["wEb"], CancellationToken.None);
            Assert.Equal("Web", Assert.Single(found).Name);
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task AddStage_PersistsStageWithDetailsAfterTheExistingOnesAndReusesStageNames()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "stages-db@example.com", "Stages User");
        var otherUser = new User($"sub-{Guid.NewGuid()}", "stages-other@example.com", "Other");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var foreignClient = new Client(otherUser.Id, "Foreign", null, null);
        foreignClient.AddContact("Bob", "bob@foreign.com", "099654321");

        // The other user's project already uses the stage name we will add, to check names are per user.
        var foreignProject = new Project(otherUser.Id, foreignClient.Id, "Foreign", null, null, null, true, null);
        foreignProject.AddStage(new StageName(otherUser.Id, "Testing"));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.AddRange(user, otherUser);
            db.Clients.AddRange(client, foreignClient);
            db.Projects.Add(foreignProject);
            await db.SaveChangesAsync();
        }

        try
        {
            var http = factory.CreateClient();
            http.DefaultRequestHeaders.Authorization = Bearer(user);

            var created = await http.PostAsJsonAsync("/api/projects", new
            {
                clientId = client.Id,
                name = "App",
                hasStages = true,
                stages = new[] { new { stageName = "Design" } }
            });
            Assert.Equal(HttpStatusCode.Created, created.StatusCode);
            var projectId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

            var response = await http.PostAsJsonAsync($"/api/projects/{projectId}/stages", new
            {
                stageName = "Testing",
                description = "QA round",
                status = "InReview",
                estimatedHours = 8.25,
                dueDate = "2027-04-15",
                hasDeliverable = true
            });
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            var stageId = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

            // The detail reads the new stage back from the database, after the existing one.
            var detail = await http.GetFromJsonAsync<JsonElement>($"/api/projects/{projectId}");
            var stages = detail.GetProperty("stages").EnumerateArray().ToList();
            Assert.Equal(["Design", "Testing"], stages.Select(s => s.GetProperty("name").GetString()));
            var testing = stages[1];
            Assert.Equal(stageId, testing.GetProperty("id").GetGuid());
            Assert.Equal(1, testing.GetProperty("position").GetInt32());
            Assert.Equal("QA round", testing.GetProperty("description").GetString());
            Assert.Equal("InReview", testing.GetProperty("status").GetString());
            Assert.Equal(8.25m, testing.GetProperty("estimatedHours").GetDecimal());
            Assert.Equal("2027-04-15", testing.GetProperty("dueDate").GetString());
            Assert.True(testing.GetProperty("hasDeliverable").GetBoolean());

            // The same type again, in another case, is rejected; the user keeps two stage names.
            var duplicate = await http.PostAsJsonAsync(
                $"/api/projects/{projectId}/stages", new { stageName = "DESIGN" });
            Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
            var stageNames = await http.GetFromJsonAsync<JsonElement>("/api/stage-names");
            Assert.Equal(
                ["Design", "Testing"],
                stageNames.EnumerateArray().Select(n => n.GetProperty("name").GetString()));

            // A project without stages keeps only its hidden generic stage.
            var generic = await http.PostAsJsonAsync(
                "/api/projects", new { clientId = client.Id, name = "Logo" });
            var genericId = (await generic.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
            Assert.Equal(
                HttpStatusCode.Conflict,
                (await http.PostAsJsonAsync($"/api/projects/{genericId}/stages", new { stageName = "Design" })).StatusCode);

            // The real repository does not let the user reach another user's project.
            Assert.Equal(
                HttpStatusCode.NotFound,
                (await http.PostAsJsonAsync(
                    $"/api/projects/{foreignProject.Id}/stages", new { stageName = "Design" })).StatusCode);

            using var verifyScope = factory.Services.CreateScope();
            var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();

            Assert.True((await verifyDb.Stages.AsNoTracking().SingleAsync(s => s.ProjectId == genericId)).IsGeneric);
            Assert.Single(await verifyDb.Stages.AsNoTracking().Where(s => s.ProjectId == foreignProject.Id).ToListAsync());

            // "Testing" was created for this user even though the other user has one with that name.
            var stored = await verifyDb.Stages.AsNoTracking().Include(s => s.StageName).SingleAsync(s => s.Id == stageId);
            Assert.Equal(user.Id, stored.StageName!.UserId);
            Assert.True(stored.HasDeliverable);
        }
        finally
        {
            // Deleting the users cascades to clients, projects, stages and stage names.
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id || u.Id == otherUser.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task Update_PersistsDataSyncsTagsAndKeepsStages()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "projects-update@example.com", "Db User");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var otherClient = new Client(user.Id, "Globex", null, null);
        otherClient.AddContact("Bob", "bob@globex.com", "099654321");

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Clients.AddRange(client, otherClient);
            await db.SaveChangesAsync();
        }

        try
        {
            var http = factory.CreateClient();
            http.DefaultRequestHeaders.Authorization = Bearer(user);

            var created = await http.PostAsJsonAsync("/api/projects", new
            {
                clientId = client.Id,
                name = "Website",
                description = "Old",
                hasStages = true,
                stages = new[] { new { stageName = "Design" }, new { stageName = "Development" } },
                tags = new[] { "Branding", "Old" }
            });
            Assert.Equal(HttpStatusCode.Created, created.StatusCode);
            var projectId = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();

            var response = await http.PutAsJsonAsync($"/api/projects/{projectId}", new
            {
                clientId = otherClient.Id,
                name = "App",
                status = "InProgress",
                tags = new[] { "branding", "Web" },
                version = 0
            });
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);

            var detail = await http.GetFromJsonAsync<JsonElement>($"/api/projects/{projectId}");
            Assert.Equal("App", detail.GetProperty("name").GetString());
            Assert.Equal(1, detail.GetProperty("version").GetInt32());
            Assert.Equal(otherClient.Id, detail.GetProperty("clientId").GetGuid());
            Assert.Equal(JsonValueKind.Null, detail.GetProperty("description").ValueKind);
            Assert.Equal(
                ["Branding", "Web"],
                detail.GetProperty("tags").EnumerateArray().Select(t => t.GetProperty("name").GetString()));
            Assert.Equal(
                ["Design", "Development"],
                detail.GetProperty("stages").EnumerateArray().Select(s => s.GetProperty("name").GetString()));

            // The project moved to the other client's list.
            var oldList = await http.GetFromJsonAsync<JsonElement>($"/api/clients/{client.Id}/projects");
            Assert.Equal(0, oldList.GetArrayLength());

            using var verifyScope = factory.Services.CreateScope();
            var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
            var saved = await verifyDb.Projects.AsNoTracking().SingleAsync(p => p.Id == projectId);
            Assert.NotNull(saved.UpdatedAt);
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task GetById_ReturnsTaskCountPerStage()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "projects-counts@example.com", "Db User");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");

        var project = new Project(user.Id, client.Id, "App", null, null, null, true, null);
        var design = project.AddStage(new StageName(user.Id, "Design"));
        var development = project.AddStage(new StageName(user.Id, "Development"));
        // Another project's tasks must not be counted.
        var otherProject = new Project(user.Id, client.Id, "Other", null, null, null, false, null);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Clients.Add(client);
            db.Projects.AddRange(project, otherProject);
            db.Tasks.AddRange(
                new ProjectTask(design.Id, "Wireframes", null, null, null, false, null),
                new ProjectTask(design.Id, "Mockups", null, null, null, false, null),
                new ProjectTask(otherProject.Stages.Single().Id, "Elsewhere", null, null, null, false, null));
            await db.SaveChangesAsync();
        }

        try
        {
            var http = factory.CreateClient();
            http.DefaultRequestHeaders.Authorization = Bearer(user);

            var detail = await http.GetFromJsonAsync<JsonElement>($"/api/projects/{project.Id}");

            var counts = detail.GetProperty("stages").EnumerateArray()
                .ToDictionary(s => s.GetProperty("id").GetGuid(), s => s.GetProperty("taskCount").GetInt32());
            Assert.Equal(2, counts[design.Id]);
            Assert.Equal(0, counts[development.Id]);
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task UpdateStage_PersistsTypeAndDetailsAndKeepsTasks()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "stages-update@example.com", "Db User");
        var otherUser = new User($"sub-{Guid.NewGuid()}", "stages-update-other@example.com", "Other");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var foreignClient = new Client(otherUser.Id, "Foreign", null, null);
        foreignClient.AddContact("Bob", "bob@foreign.com", "099654321");

        var project = new Project(user.Id, client.Id, "App", null, null, null, true, null);
        project.AddStage(new StageName(user.Id, "Design"));
        var development = project.AddStage(
            new StageName(user.Id, "Development"), new StageDetails("Old", ProjectStatus.Planning, 3m));
        var task = new ProjectTask(development.Id, "API", null, 2m, null, false, null);
        var withoutStages = new Project(user.Id, client.Id, "Logo", null, null, null, false, null);
        var foreignProject = new Project(otherUser.Id, foreignClient.Id, "Foreign", null, null, null, true, null);
        var foreignStage = foreignProject.AddStage(new StageName(otherUser.Id, "Design"));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.AddRange(user, otherUser);
            db.Clients.AddRange(client, foreignClient);
            db.Projects.AddRange(project, withoutStages, foreignProject);
            db.Tasks.Add(task);
            await db.SaveChangesAsync();
        }

        try
        {
            var http = factory.CreateClient();
            http.DefaultRequestHeaders.Authorization = Bearer(user);
            var route = $"/api/projects/{project.Id}/stages/{development.Id}";

            var response = await http.PutAsJsonAsync(route, new
            {
                stageName = "Testing",
                description = "QA round",
                status = "InReview",
                estimatedHours = 8.25,
                dueDate = "2027-04-15",
                hasDeliverable = true
            });
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal(1, (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("taskCount").GetInt32());

            // The detail reads the edited stage back from the database, in the same position.
            var detail = await http.GetFromJsonAsync<JsonElement>($"/api/projects/{project.Id}");
            var stages = detail.GetProperty("stages").EnumerateArray().ToList();
            Assert.Equal(["Design", "Testing"], stages.Select(s => s.GetProperty("name").GetString()));
            var testing = stages[1];
            Assert.Equal(development.Id, testing.GetProperty("id").GetGuid());
            Assert.Equal("QA round", testing.GetProperty("description").GetString());
            Assert.Equal("InReview", testing.GetProperty("status").GetString());
            Assert.Equal(8.25m, testing.GetProperty("estimatedHours").GetDecimal());
            Assert.Equal("2027-04-15", testing.GetProperty("dueDate").GetString());
            Assert.True(testing.GetProperty("hasDeliverable").GetBoolean());
            Assert.Equal(1, testing.GetProperty("taskCount").GetInt32());

            // "Testing" was created on the fly; the old type stays available for other stages.
            var stageNames = await http.GetFromJsonAsync<JsonElement>("/api/stage-names");
            Assert.Equal(
                ["Design", "Development", "Testing"],
                stageNames.EnumerateArray().Select(n => n.GetProperty("name").GetString()).Order());

            // The type of the other stage, in another case, is rejected.
            Assert.Equal(
                HttpStatusCode.Conflict,
                (await http.PutAsJsonAsync(route, new { stageName = "DESIGN" })).StatusCode);

            // The hidden generic stage cannot be edited, and another user's stage is not found.
            var generic = withoutStages.Stages.Single();
            Assert.Equal(
                HttpStatusCode.Conflict,
                (await http.PutAsJsonAsync(
                    $"/api/projects/{withoutStages.Id}/stages/{generic.Id}", new { stageName = "Design" })).StatusCode);
            Assert.Equal(
                HttpStatusCode.NotFound,
                (await http.PutAsJsonAsync(
                    $"/api/projects/{foreignProject.Id}/stages/{foreignStage.Id}", new { stageName = "Hacked" })).StatusCode);

            using var verifyScope = factory.Services.CreateScope();
            var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();

            var stored = await verifyDb.Stages.AsNoTracking().SingleAsync(s => s.Id == development.Id);
            Assert.NotNull(stored.UpdatedAt);
            Assert.Equal(1, stored.Position);

            // Editing the stage leaves its tasks as they were.
            var storedTask = await verifyDb.Tasks.AsNoTracking().SingleAsync(t => t.Id == task.Id);
            Assert.Equal(development.Id, storedTask.StageId);
            Assert.Equal("API", storedTask.Name);
            Assert.Equal(2m, storedTask.EstimatedHours);
            Assert.Equal(task.UpdatedAt, storedTask.UpdatedAt, TimeSpan.FromMilliseconds(1));

            var storedGeneric = await verifyDb.Stages.AsNoTracking().SingleAsync(s => s.Id == generic.Id);
            Assert.True(storedGeneric.IsGeneric);
            Assert.Null(storedGeneric.StageNameId);
            Assert.Null(storedGeneric.UpdatedAt);
            var storedForeign = await verifyDb.Stages.AsNoTracking().SingleAsync(s => s.Id == foreignStage.Id);
            Assert.Null(storedForeign.UpdatedAt);
        }
        finally
        {
            // Deleting the users cascades to clients, projects, stages, tasks and stage names.
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id || u.Id == otherUser.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task DeleteStage_DeletesStageWithItsTasksAndRenumbersTheRest()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "stages-delete@example.com", "Db User");
        var otherUser = new User($"sub-{Guid.NewGuid()}", "stages-delete-other@example.com", "Other");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var foreignClient = new Client(otherUser.Id, "Foreign", null, null);
        foreignClient.AddContact("Bob", "bob@foreign.com", "099654321");

        var project = new Project(user.Id, client.Id, "App", null, null, null, true, null);
        var design = project.AddStage(new StageName(user.Id, "Design"));
        var development = project.AddStage(new StageName(user.Id, "Development"));
        var testing = project.AddStage(new StageName(user.Id, "Testing"));
        var urgent = new Tag(user.Id, "Urgent");
        var deletedTask = new ProjectTask(development.Id, "API", null, null, null, false, null);
        deletedTask.AddTag(urgent);
        var secondDeletedTask = new ProjectTask(development.Id, "DB", null, null, null, false, null);
        var keptTask = new ProjectTask(testing.Id, "QA", null, null, null, false, null);
        keptTask.AddTag(urgent);
        var withoutStages = new Project(user.Id, client.Id, "Logo", null, null, null, false, null);
        var foreignProject = new Project(otherUser.Id, foreignClient.Id, "Foreign", null, null, null, true, null);
        var foreignStage = foreignProject.AddStage(new StageName(otherUser.Id, "Design"));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.AddRange(user, otherUser);
            db.Clients.AddRange(client, foreignClient);
            db.Projects.AddRange(project, withoutStages, foreignProject);
            db.Tasks.AddRange(deletedTask, secondDeletedTask, keptTask);
            await db.SaveChangesAsync();
        }

        try
        {
            var http = factory.CreateClient();
            http.DefaultRequestHeaders.Authorization = Bearer(user);

            var response = await http.DeleteAsync($"/api/projects/{project.Id}/stages/{development.Id}");
            Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);

            // The detail no longer lists the stage, and the rest keep their order.
            var detail = await http.GetFromJsonAsync<JsonElement>($"/api/projects/{project.Id}");
            var stages = detail.GetProperty("stages").EnumerateArray().ToList();
            Assert.Equal(["Design", "Testing"], stages.Select(s => s.GetProperty("name").GetString()));
            Assert.Equal([0, 1], stages.Select(s => s.GetProperty("position").GetInt32()));

            // A second delete of the same stage, the hidden generic stage and another user's stage.
            Assert.Equal(
                HttpStatusCode.NotFound,
                (await http.DeleteAsync($"/api/projects/{project.Id}/stages/{development.Id}")).StatusCode);
            var generic = withoutStages.Stages.Single();
            Assert.Equal(
                HttpStatusCode.Conflict,
                (await http.DeleteAsync($"/api/projects/{withoutStages.Id}/stages/{generic.Id}")).StatusCode);
            Assert.Equal(
                HttpStatusCode.NotFound,
                (await http.DeleteAsync($"/api/projects/{foreignProject.Id}/stages/{foreignStage.Id}")).StatusCode);

            // A new stage goes after the remaining ones instead of repeating a position.
            var added = await http.PostAsJsonAsync($"/api/projects/{project.Id}/stages", new { stageName = "Deploy" });
            Assert.Equal(HttpStatusCode.Created, added.StatusCode);
            Assert.Equal(2, (await added.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("position").GetInt32());

            using var verifyScope = factory.Services.CreateScope();
            var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();

            Assert.False(await verifyDb.Stages.AnyAsync(s => s.Id == development.Id));
            Assert.Equal(1, (await verifyDb.Stages.AsNoTracking().SingleAsync(s => s.Id == testing.Id)).Position);
            Assert.Equal(0, (await verifyDb.Stages.AsNoTracking().SingleAsync(s => s.Id == design.Id)).Position);

            // The database cascade removed the stage's tasks and their tags; other tasks and the tag stay.
            Assert.False(await verifyDb.Tasks.AnyAsync(t => t.Id == deletedTask.Id || t.Id == secondDeletedTask.Id));
            Assert.False(await verifyDb.TaskTags.AnyAsync(tt => tt.TaskId == deletedTask.Id));
            Assert.True(await verifyDb.Tasks.AnyAsync(t => t.Id == keptTask.Id));
            Assert.True(await verifyDb.TaskTags.AnyAsync(tt => tt.TaskId == keptTask.Id));
            Assert.True(await verifyDb.Tags.AnyAsync(t => t.Id == urgent.Id));

            // The stage type is kept for the user's other projects.
            Assert.True(await verifyDb.StageNames.AnyAsync(n => n.Id == development.StageNameId));

            Assert.True(await verifyDb.Stages.AnyAsync(s => s.Id == generic.Id));
            Assert.True(await verifyDb.Stages.AnyAsync(s => s.Id == foreignStage.Id));
        }
        finally
        {
            // Deleting the users cascades to clients, projects, stages, tasks, tags and stage names.
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id || u.Id == otherUser.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task DeleteStage_WhenAStageWasAddedConcurrently_RetriesAndKeepsPositionsContiguous()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "stages-delete-race@example.com", "Db User");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var project = new Project(user.Id, client.Id, "App", null, null, null, true, null);
        var design = project.AddStage(new StageName(user.Id, "Design"));
        project.AddStage(new StageName(user.Id, "Development"));
        project.AddStage(new StageName(user.Id, "Testing"));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Clients.Add(client);
            db.Projects.Add(project);
            await db.SaveChangesAsync();
        }

        try
        {
            // Request B loads the three stages and removes "Design", renumbering the rest, but has
            // not saved yet.
            using var scopeB = factory.Services.CreateScope();
            var projectsB = scopeB.ServiceProvider.GetRequiredService<IProjectRepository>();
            var projectB = await projectsB.GetForUpdateAsync(user.Id, project.Id, CancellationToken.None);
            projectB!.RemoveStage(design.Id);

            // Meanwhile request A adds "Deploy" at position 3, computed from the same three stages.
            using (var scopeA = factory.Services.CreateScope())
            {
                var resultA = await scopeA.ServiceProvider.GetRequiredService<AddStageService>().AddAsync(
                    user.Id, new AddStageCommand(project.Id, new StageInput("Deploy")), CancellationToken.None);
                Assert.True(resultA.Succeeded);
            }

            // A bumped StagesVersion, so B's stale save is rejected instead of leaving positions
            // [0, 1, 3]; the service's retry starts from the four stages A left.
            Assert.False(await projectsB.TrySaveChangesAsync(CancellationToken.None));
            var retryB = await scopeB.ServiceProvider.GetRequiredService<DeleteStageService>().DeleteAsync(
                user.Id, project.Id, design.Id, CancellationToken.None);
            Assert.True(retryB.Succeeded);

            using var verifyScope = factory.Services.CreateScope();
            var stored = await verifyScope.ServiceProvider.GetRequiredService<AppDbContext>().Stages.AsNoTracking()
                .Where(s => s.ProjectId == project.Id)
                .OrderBy(s => s.Position)
                .Select(s => new { s.Position, Name = s.StageName!.Name })
                .ToListAsync();
            Assert.Equal(["Development", "Testing", "Deploy"], stored.Select(s => s.Name));
            Assert.Equal([0, 1, 2], stored.Select(s => s.Position));
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task UpdateStage_ReturnsStageAlreadyExists_WhenAConcurrentEditSavedTheSameTypeFirst()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "stages-race@example.com", "Db User");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var project = new Project(user.Id, client.Id, "App", null, null, null, true, null);
        var design = project.AddStage(new StageName(user.Id, "Design"));
        var development = project.AddStage(new StageName(user.Id, "Development"));
        // Existing type that no stage uses yet, so both requests pass the service's check.
        var testing = new StageName(user.Id, "Testing");

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Clients.Add(client);
            db.Projects.Add(project);
            db.StageNames.Add(testing);
            await db.SaveChangesAsync();
        }

        try
        {
            // Request B loads the project and moves "Development" to "Testing", but has not saved yet.
            using var scopeB = factory.Services.CreateScope();
            var projectsB = scopeB.ServiceProvider.GetRequiredService<IProjectRepository>();
            var stageNamesB = scopeB.ServiceProvider.GetRequiredService<IStageNameRepository>();
            var projectB = await projectsB.GetForUpdateAsync(user.Id, project.Id, CancellationToken.None);
            var testingB = Assert.Single(await stageNamesB.FindByNamesAsync(user.Id, ["Testing"], CancellationToken.None));
            projectB!.UpdateStage(development.Id, testingB, new StageDetails());

            // Meanwhile request A moves "Design" to "Testing" and saves first.
            using (var scopeA = factory.Services.CreateScope())
            {
                var resultA = await scopeA.ServiceProvider.GetRequiredService<UpdateStageService>().UpdateAsync(
                    user.Id, new UpdateStageCommand(project.Id, design.Id, new StageInput("Testing")), CancellationToken.None);
                Assert.True(resultA.Succeeded);
            }

            // The unique (ProjectId, StageNameId) index rejects B's save, and the service's retry,
            // which starts from a clean unit of work, now sees the stage A saved.
            Assert.False(await projectsB.TrySaveChangesAsync(CancellationToken.None));
            var retryB = await scopeB.ServiceProvider.GetRequiredService<UpdateStageService>().UpdateAsync(
                user.Id, new UpdateStageCommand(project.Id, development.Id, new StageInput("Testing")), CancellationToken.None);
            Assert.Equal(UpdateStageError.StageAlreadyExists, retryB.Error);

            using var verifyScope = factory.Services.CreateScope();
            var stored = await verifyScope.ServiceProvider.GetRequiredService<AppDbContext>().Stages.AsNoTracking()
                .Where(s => s.ProjectId == project.Id)
                .ToDictionaryAsync(s => s.Id, s => s.StageNameId);
            Assert.Equal(testing.Id, stored[design.Id]);
            Assert.Equal(development.StageNameId, stored[development.Id]);
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    [RequiresDatabaseFact]
    public async Task ChangeStatus_WhenTheProjectWasEditedConcurrently_RetriesAndKeepsTheEdit()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "projects-status-race@example.com", "Db User");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var project = new Project(user.Id, client.Id, "App", "Old", null, null, false, null);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(user);
            db.Clients.Add(client);
            db.Projects.Add(project);
            await db.SaveChangesAsync();
        }

        try
        {
            // Request B loads the project and changes its status, but has not saved yet.
            using var scopeB = factory.Services.CreateScope();
            var projectsB = scopeB.ServiceProvider.GetRequiredService<IProjectRepository>();
            var projectB = await projectsB.GetForUpdateAsync(user.Id, project.Id, CancellationToken.None);
            projectB!.ChangeStatus(ProjectStatus.Finished);

            // Meanwhile request A edits the description from the form, at the version it read.
            using (var scopeA = factory.Services.CreateScope())
            {
                var resultA = await scopeA.ServiceProvider.GetRequiredService<UpdateProjectService>().UpdateAsync(
                    user.Id,
                    project.Id,
                    new UpdateProjectCommand(client.Id, "App", "Newer", null, null, ProjectStatus.Planning, null, [], 0),
                    CancellationToken.None);
                Assert.True(resultA.Succeeded);
            }

            // A bumped Version, so B's stale save is rejected instead of writing back "Old";
            // the service's retry changes the status on top of A's edit.
            Assert.False(await projectsB.TrySaveChangesAsync(CancellationToken.None));
            var retryB = await scopeB.ServiceProvider.GetRequiredService<UpdateProjectService>().ChangeStatusAsync(
                user.Id, project.Id, ProjectStatus.Finished, CancellationToken.None);
            Assert.True(retryB.Succeeded);

            using var verifyScope = factory.Services.CreateScope();
            var stored = await verifyScope.ServiceProvider.GetRequiredService<AppDbContext>().Projects.AsNoTracking()
                .SingleAsync(p => p.Id == project.Id);
            Assert.Equal("Newer", stored.Description);
            Assert.Equal(ProjectStatus.Finished, stored.Status);
            Assert.Equal(2, stored.Version);

            // A form still open at version 1 can no longer overwrite the status change.
            using var staleScope = factory.Services.CreateScope();
            var stale = await staleScope.ServiceProvider.GetRequiredService<UpdateProjectService>().UpdateAsync(
                user.Id,
                project.Id,
                new UpdateProjectCommand(client.Id, "App", "Stale", null, null, ProjectStatus.Planning, null, [], 1),
                CancellationToken.None);
            Assert.Equal(UpdateProjectError.ProjectChanged, stale.Error);
        }
        finally
        {
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id).ExecuteDeleteAsync();
        }
    }

    private AuthenticationHeaderValue Bearer(User user)
    {
        var jwtOptions = factory.Services.GetRequiredService<IOptions<JwtOptions>>();
        return new AuthenticationHeaderValue("Bearer", new JwtTokenGenerator(jwtOptions).Generate(user));
    }
}
