using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kioskitos.Infrastructure.Persistence;

public sealed class ProjectTaskRepository(AppDbContext db) : IProjectTaskRepository
{
    public async Task AddAsync(ProjectTask task, CancellationToken ct) =>
        await db.Tasks.AddAsync(task, ct);

    // A single task comes whole, with its planned blocks: they are part of it, and moving or
    // removing one needs it loaded. Lists leave them out.
    public Task<ProjectTask?> GetByIdAsync(Guid userId, Guid taskId, CancellationToken ct) =>
        OwnedBy(userId).Include(t => t.Plannings).FirstOrDefaultAsync(t => t.Id == taskId, ct);

    public Task<ProjectTask?> FindForUpdateAsync(Guid userId, Guid taskId, CancellationToken ct) =>
        OwnedBy(userId, tracked: true).Include(t => t.Plannings).FirstOrDefaultAsync(t => t.Id == taskId, ct);

    public async Task<IReadOnlyList<ProjectTask>> ListByProjectAsync(
        Guid userId, Guid projectId, ProjectStatus? status, CancellationToken ct) =>
        await WithStatus(OwnedBy(userId, projectId), status).ToListAsync(ct);

    public async Task<IReadOnlyList<ProjectTask>> ListByStageAsync(
        Guid userId, Guid stageId, ProjectStatus? status, CancellationToken ct) =>
        await WithStatus(OwnedBy(userId).Where(t => t.StageId == stageId), status).ToListAsync(ct);

    public void Remove(ProjectTask task) => db.Tasks.Remove(task);

    public Task SaveChangesAsync(CancellationToken ct) =>
        db.SaveChangesAsync(ct);

    public async Task<bool> TrySaveChangesAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException
                                           || ex.InnerException is PostgresException
                                           {
                                               SqlState: PostgresErrorCodes.UniqueViolation
                                           })
        {
            // Forget the failed changes so the caller can start over cleanly.
            db.ChangeTracker.Clear();
            return false;
        }
    }

    // A task has no user of its own: ownership comes from the project of its stage.
    // Only updates need tracking; the rest are read-only queries.
    private IQueryable<ProjectTask> OwnedBy(Guid userId, Guid? projectId = null, bool tracked = false) =>
        (tracked ? db.Tasks : db.Tasks.AsNoTracking())
            .Include(t => t.Tags)
            .ThenInclude(tt => tt.Tag)
            .Where(t => db.Stages.Any(s =>
                s.Id == t.StageId
                && (projectId == null || s.ProjectId == projectId)
                && db.Projects.Any(p => p.Id == s.ProjectId && p.UserId == userId)));

    private static IQueryable<ProjectTask> WithStatus(IQueryable<ProjectTask> query, ProjectStatus? status) =>
        status is null ? query : query.Where(t => t.Status == status);
}