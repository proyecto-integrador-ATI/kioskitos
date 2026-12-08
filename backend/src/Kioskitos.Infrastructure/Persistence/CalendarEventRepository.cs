using Kioskitos.Application.Events;
using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Kioskitos.Infrastructure.Persistence;

public sealed class CalendarEventRepository(AppDbContext db) : ICalendarEventRepository
{
    public async Task AddAsync(CalendarEvent calendarEvent, CancellationToken ct) =>
        await db.Events.AddAsync(calendarEvent, ct);

    public Task<CalendarEvent?> GetByIdAsync(Guid userId, Guid eventId, CancellationToken ct) =>
        db.Events.AsNoTracking().FirstOrDefaultAsync(e => e.Id == eventId && e.UserId == userId, ct);

    public Task<CalendarEvent?> FindForUpdateAsync(Guid userId, Guid eventId, CancellationToken ct) =>
        db.Events.FirstOrDefaultAsync(e => e.Id == eventId && e.UserId == userId, ct);

    public Task SaveChangesAsync(CancellationToken ct) =>
        db.SaveChangesAsync(ct);

    public async Task<bool> TrySaveChangesAsync(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            db.ChangeTracker.Clear();
            return false;
        }
    }
}
