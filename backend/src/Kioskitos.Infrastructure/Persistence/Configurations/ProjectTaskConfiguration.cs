using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Kioskitos.Infrastructure.Persistence.Configurations;

public sealed class ProjectTaskConfiguration : IEntityTypeConfiguration<ProjectTask>
{
    internal const int PriorityMaxLength = 10;

    public void Configure(EntityTypeBuilder<ProjectTask> builder)
    {
        // A planned slot has both ends and a positive length; an unplanned task has neither.
        builder.ToTable("tasks", t => t.HasCheckConstraint(
            "CK_tasks_planned_slot",
            "(\"PlannedStart\" IS NULL AND \"PlannedEnd\" IS NULL) OR \"PlannedEnd\" > \"PlannedStart\""));

        builder.HasKey(t => t.Id);
        builder.Property(t => t.Id).ValueGeneratedNever();

        // Deleting a stage deletes its tasks. The FK also creates the index used to list a stage's tasks.
        builder.HasOne<Stage>()
            .WithMany()
            .HasForeignKey(t => t.StageId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.Property(t => t.Name).HasMaxLength(ProjectTask.NameMaxLength).IsRequired();
        builder.Property(t => t.Description).HasMaxLength(ProjectTask.TextMaxLength);
        builder.Property(t => t.Comments).HasMaxLength(ProjectTask.TextMaxLength);
        builder.Property(t => t.EstimatedHours).HasPrecision(6, 2);
        builder.Property(t => t.LoggedHours).HasPrecision(6, 2);

        builder.Property(t => t.Status)
            .HasConversion<string>()
            .HasMaxLength(ProjectConfiguration.StatusMaxLength)
            .IsRequired();

        // No HasDefaultValue: Low is the CLR default, so EF would treat it as "unset" and store the DB
        // default instead. The migration fills existing rows with Medium.
        builder.Property(t => t.Priority)
            .HasConversion<string>()
            .HasMaxLength(PriorityMaxLength)
            .IsRequired();

        builder.HasMany(t => t.Tags)
            .WithOne()
            .HasForeignKey(tt => tt.TaskId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.Navigation(t => t.Tags).UsePropertyAccessMode(PropertyAccessMode.Field);

        // Not persisted yet: the task_plannings table and its migration replace PlannedStart and
        // PlannedEnd in the next step. Without this, EF would map TaskPlanning by convention.
        builder.Ignore(t => t.Plannings);
    }
}