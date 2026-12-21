using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kioskitos.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddTaskPriorityAndPlanning : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "PlannedEnd",
                table: "tasks",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "PlannedStart",
                table: "tasks",
                type: "timestamp with time zone",
                nullable: true);

            // Existing tasks start at Medium, the same priority new tasks get in the domain.
            migrationBuilder.AddColumn<string>(
                name: "Priority",
                table: "tasks",
                type: "character varying(10)",
                maxLength: 10,
                nullable: false,
                defaultValue: "Medium");

            migrationBuilder.AddCheckConstraint(
                name: "CK_tasks_planned_slot",
                table: "tasks",
                sql: "(\"PlannedStart\" IS NULL AND \"PlannedEnd\" IS NULL) OR \"PlannedEnd\" > \"PlannedStart\"");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_tasks_planned_slot",
                table: "tasks");

            migrationBuilder.DropColumn(
                name: "PlannedEnd",
                table: "tasks");

            migrationBuilder.DropColumn(
                name: "PlannedStart",
                table: "tasks");

            migrationBuilder.DropColumn(
                name: "Priority",
                table: "tasks");
        }
    }
}
