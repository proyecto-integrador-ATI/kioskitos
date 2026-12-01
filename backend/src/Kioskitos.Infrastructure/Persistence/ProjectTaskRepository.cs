using Kioskitos.Application.ProjectTasks;
using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Kioskitos.Infrastructure.Persistence;

public sealed class ProjectTaskRepository(AppDbContext db) : IProjectTaskRepository
{
    public async Task AddAsync(ProjectTask task, CancellationToken ct) =>
        await db.Tasks.AddAsync(task, ct);

    public Task SaveChangesAsync(CancellationToken ct) =>
        db.SaveChangesAsync(ct);

    public async Task<bool> TrySaveChangesAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
                                           {
                                               SqlState: PostgresErrorCodes.UniqueViolation
                                           })
        {
            // Forget the failed changes so the caller can start over cleanly.
            db.ChangeTracker.Clear();
            return false;
        }
    }
}