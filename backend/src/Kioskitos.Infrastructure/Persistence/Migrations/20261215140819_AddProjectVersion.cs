using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kioskitos.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddProjectVersion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "Version",
                table: "projects",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Version",
                table: "projects");
        }
    }
}
