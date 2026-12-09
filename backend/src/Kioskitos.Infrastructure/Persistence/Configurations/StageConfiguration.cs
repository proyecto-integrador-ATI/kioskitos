using Kioskitos.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Kioskitos.Infrastructure.Persistence.Configurations;

public sealed class StageConfiguration : IEntityTypeConfiguration<Stage>
{
    public void Configure(EntityTypeBuilder<Stage> builder)
    {
        builder.ToTable("stages");

        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id).ValueGeneratedNever();

        // Optional: the generic stage has no name. A name in use cannot be deleted.
        builder.HasOne(s => s.StageName)
            .WithMany()
            .HasForeignKey(s => s.StageNameId)
            .OnDelete(DeleteBehavior.Restrict);

        // A type is used at most once per project. The services check it too, but two concurrent
        // requests can both pass that check; this index makes the second save fail, and the
        // services' retry then reports StageAlreadyExists. NULLs are distinct in Postgres, so the
        // generic stage (no name) is not affected.
        builder.HasIndex(s => new { s.ProjectId, s.StageNameId }).IsUnique();

        builder.Property(s => s.Description).HasMaxLength(Stage.DescriptionMaxLength);
        builder.Property(s => s.EstimatedHours).HasPrecision(8, 2);

        builder.Property(s => s.Status)
            .HasConversion<string>()
            .HasMaxLength(ProjectConfiguration.StatusMaxLength)
            .IsRequired();
    }
}
