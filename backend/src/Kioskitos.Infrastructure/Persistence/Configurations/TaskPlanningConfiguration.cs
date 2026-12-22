using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Kioskitos.Infrastructure.Persistence.Configurations;

public sealed class TaskPlanningConfiguration : IEntityTypeConfiguration<TaskPlanning>
{
    public void Configure(EntityTypeBuilder<TaskPlanning> builder)
    {
        // Same rules as TimeSlot, so rows written outside the domain cannot break them either.
        builder.ToTable("task_plannings", t => t.HasCheckConstraint(
            "CK_task_plannings_slot",
            "\"EndsAt\" > \"StartsAt\""));

        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();

        // The slot is a value object: its parts are plain columns of the planning, not another table.
        // The column names are set so they stay readable (StartsAt instead of Slot_StartsAt).
        builder.ComplexProperty(p => p.Slot, slot =>
        {
            slot.Property(s => s.StartsAt).HasColumnName("StartsAt");
            slot.Property(s => s.EndsAt).HasColumnName("EndsAt");
            slot.Property(s => s.IsAllDay).HasColumnName("IsAllDay");
        });

        // The FK to tasks (configured in ProjectTaskConfiguration) also creates the index by TaskId.
    }
}
