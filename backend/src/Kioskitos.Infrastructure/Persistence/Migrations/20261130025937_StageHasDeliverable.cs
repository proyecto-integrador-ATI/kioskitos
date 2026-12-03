using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kioskitos.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class StageHasDeliverable : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "HasDeliverable",
                table: "stages",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            // No code ever set the old text column, but a stage that somehow has one did have a deliverable.
            migrationBuilder.Sql(
                """UPDATE stages SET "HasDeliverable" = TRUE WHERE NULLIF(BTRIM("Deliverable"), '') IS NOT NULL;""");

            migrationBuilder.DropColumn(
                name: "Deliverable",
                table: "stages");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "HasDeliverable",
                table: "stages");

            migrationBuilder.AddColumn<string>(
                name: "Deliverable",
                table: "stages",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);
        }
    }
}
