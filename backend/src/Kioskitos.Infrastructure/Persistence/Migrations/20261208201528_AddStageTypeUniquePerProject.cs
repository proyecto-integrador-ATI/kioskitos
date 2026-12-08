using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kioskitos.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddStageTypeUniquePerProject : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_stages_ProjectId",
                table: "stages");

            migrationBuilder.CreateIndex(
                name: "IX_stages_ProjectId_StageNameId",
                table: "stages",
                columns: new[] { "ProjectId", "StageNameId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_stages_ProjectId_StageNameId",
                table: "stages");

            migrationBuilder.CreateIndex(
                name: "IX_stages_ProjectId",
                table: "stages",
                column: "ProjectId");
        }
    }
}
