using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Kioskitos.Infrastructure.Persistence.Configurations;

public sealed class CalendarEventConfiguration : IEntityTypeConfiguration<CalendarEvent>
{
    private const int EnumMaxLength = 30;

    // Google allows client event ids of up to 1024 characters.
    private const int GoogleEventIdMaxLength = 1024;

    public void Configure(EntityTypeBuilder<CalendarEvent> builder)
    {
        // At most one direct link; the domain checks it too, this guards against other writers.
        builder.ToTable("events", t => t.HasCheckConstraint(
            "CK_events_single_link",
            "num_nonnulls(\"ClientId\", \"ProjectId\", \"StageId\", \"TaskId\") <= 1"));

        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id).ValueGeneratedNever();

        builder.HasOne<User>()
            .WithMany()
            .HasForeignKey(e => e.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        // Deleting the linked entity keeps the event, unlinked (KSK-34).
        builder.HasOne<Client>()
            .WithMany()
            .HasForeignKey(e => e.ClientId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasOne<Project>()
            .WithMany()
            .HasForeignKey(e => e.ProjectId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasOne<Stage>()
            .WithMany()
            .HasForeignKey(e => e.StageId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasOne<ProjectTask>()
            .WithMany()
            .HasForeignKey(e => e.TaskId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.Property(e => e.Title).HasMaxLength(CalendarEvent.TitleMaxLength).IsRequired();
        builder.Property(e => e.Description).HasMaxLength(CalendarEvent.DescriptionMaxLength);
        builder.Property(e => e.GoogleEventId).HasMaxLength(GoogleEventIdMaxLength);

        builder.Property(e => e.SyncStatus)
            .HasConversion<string>()
            .HasMaxLength(EnumMaxLength)
            .IsRequired();

        builder.Property(e => e.SyncError)
            .HasConversion<string>()
            .HasMaxLength(EnumMaxLength);

        // Postgres' xmin as the row version: a save over a newer version fails instead of overwriting it,
        // e.g. a retry that failed after another one already synced the event.
        builder.Property<uint>("Version").IsRowVersion();

        builder.Ignore(e => e.Link);
        builder.Ignore(e => e.RequestedGoogleEventId);

        // The agenda lists a user's events by date.
        builder.HasIndex(e => new { e.UserId, e.StartsAt });
    }
}
