using Kioskitos.Domain.Entities;
using Kioskitos.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Kioskitos.API.Tests;

/// <summary>Checks the task queries against the real database: ownership through stage and project, filters and tags.</summary>
public sealed class ProjectTasksDatabaseTests(KioskitosWebApplicationFactory factory)
    : IClassFixture<KioskitosWebApplicationFactory>
{
    [RequiresDatabaseFact]
    public async Task Queries_ReturnOnlyTheUsersTasksWithTags()
    {
        var user = new User($"sub-{Guid.NewGuid()}", "tasks-db@example.com", "Db User");
        var otherUser = new User($"sub-{Guid.NewGuid()}", "tasks-other@example.com", "Other");
        var client = new Client(user.Id, "Acme", null, null);
        client.AddContact("Ana", "ana@acme.com", "099123456");
        var foreignClient = new Client(otherUser.Id, "Foreign", null, null);
        foreignClient.AddContact("Bob", "bob@foreign.com", "099654321");

        var project = new Project(user.Id, client.Id, "App", null, null, null, true, null);
        project.AddStage(new StageName(user.Id, "Design"));
        project.AddStage(new StageName(user.Id, "Development"));
        var design = project.Stages.Single(s => s.StageName!.Name == "Design");
        var development = project.Stages.Single(s => s.StageName!.Name == "Development");
        var foreignProject = new Project(otherUser.Id, foreignClient.Id, "Nope", null, null, null, false, null);

        var wireframes = new ProjectTask(design.Id, "Wireframes", null, null, null, false, null, ProjectStatus.InProgress);
        wireframes.AddTag(new Tag(user.Id, "Web"));
        var landing = new ProjectTask(development.Id, "Landing", null, null, null, false, null);
        var foreignTask = new ProjectTask(foreignProject.Stages.Single().Id, "Hidden", null, null, null, false, null);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.AddRange(user, otherUser);
            db.Clients.AddRange(client, foreignClient);
            db.Projects.AddRange(project, foreignProject);
            db.Tasks.AddRange(wireframes, landing, foreignTask);
            await db.SaveChangesAsync();
        }

        try
        {
            using var scope = factory.Services.CreateScope();
            var repository = new ProjectTaskRepository(scope.ServiceProvider.GetRequiredService<AppDbContext>());
            var ct = CancellationToken.None;

            var all = await repository.ListByProjectAsync(user.Id, project.Id, null, ct);
            Assert.Equal(["Landing", "Wireframes"], all.Select(t => t.Name).Order());
            Assert.Equal("Web", Assert.Single(all.Single(t => t.Id == wireframes.Id).Tags).Tag.Name);

            var inProgress = await repository.ListByProjectAsync(user.Id, project.Id, ProjectStatus.InProgress, ct);
            Assert.Equal(wireframes.Id, Assert.Single(inProgress).Id);

            var ofDesign = await repository.ListByStageAsync(user.Id, design.Id, null, ct);
            Assert.Equal(wireframes.Id, Assert.Single(ofDesign).Id);

            Assert.NotNull(await repository.GetByIdAsync(user.Id, landing.Id, ct));
            Assert.Null(await repository.GetByIdAsync(user.Id, foreignTask.Id, ct));
            Assert.Empty(await repository.ListByProjectAsync(user.Id, foreignProject.Id, null, ct));
            Assert.Empty(await repository.ListByStageAsync(user.Id, foreignProject.Stages.Single().Id, null, ct));
        }
        finally
        {
            // Deleting the users cascades to clients, projects, stages, tasks and tags.
            using var cleanupScope = factory.Services.CreateScope();
            await cleanupScope.ServiceProvider.GetRequiredService<AppDbContext>()
                .Users.Where(u => u.Id == user.Id || u.Id == otherUser.Id).ExecuteDeleteAsync();
        }
    }
}
