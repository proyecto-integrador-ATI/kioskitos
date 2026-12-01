using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Kioskitos.Infrastructure.Persistence.Configurations;

public sealed class ProjectTaskTagConfiguration : IEntityTypeConfiguration<ProjectTaskTag>
{
    public void Configure(EntityTypeBuilder<ProjectTaskTag> builder)
    {
        builder.ToTable("task_tags");

        // The composite key also prevents tagging a task twice with the same tag.
        builder.HasKey(tt => new { tt.TaskId, tt.TagId });

        builder.HasOne(tt => tt.Tag)
            .WithMany()
            .HasForeignKey(tt => tt.TagId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}