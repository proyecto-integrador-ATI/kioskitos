using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Kioskitos.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Moves the single planned slot of a task (PlannedStart/PlannedEnd) to its own table, so a task
    /// can be planned in several blocks. Hand-edited: the scaffolded version dropped the columns
    /// before creating the table, losing the slots already planned.
    /// </summary>
    public partial class MoveTaskPlanningToOwnTable : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "task_plannings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TaskId = table.Column<Guid>(type: "uuid", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    EndsAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    IsAllDay = table.Column<bool>(type: "boolean", nullable: false),
                    StartsAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_task_plannings", x => x.Id);
                    table.CheckConstraint("CK_task_plannings_slot", "\"EndsAt\" > \"StartsAt\"");
                    table.ForeignKey(
                        name: "FK_task_plannings_tasks_TaskId",
                        column: x => x.TaskId,
                        principalTable: "tasks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_task_plannings_TaskId",
                table: "task_plannings",
                column: "TaskId");

            // Each planned task becomes one timed block. The old slot had no all-day option, and its
            // creation time was not kept, so the task's last update stands for it.
            migrationBuilder.Sql("""
                INSERT INTO task_plannings ("Id", "TaskId", "StartsAt", "EndsAt", "IsAllDay", "CreatedAt", "UpdatedAt")
                SELECT gen_random_uuid(), "Id", "PlannedStart", "PlannedEnd", FALSE, "UpdatedAt", "UpdatedAt"
                FROM tasks
                WHERE "PlannedStart" IS NOT NULL AND "PlannedEnd" IS NOT NULL;
                """);

            migrationBuilder.DropCheckConstraint(
                name: "CK_tasks_planned_slot",
                table: "tasks");

            migrationBuilder.DropColumn(
                name: "PlannedEnd",
                table: "tasks");

            migrationBuilder.DropColumn(
                name: "PlannedStart",
                table: "tasks");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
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

            migrationBuilder.AddCheckConstraint(
                name: "CK_tasks_planned_slot",
                table: "tasks",
                sql: "(\"PlannedStart\" IS NULL AND \"PlannedEnd\" IS NULL) OR \"PlannedEnd\" > \"PlannedStart\"");

            // The old model holds one slot per task: keep the earliest block and lose the rest.
            migrationBuilder.Sql("""
                UPDATE tasks AS t
                SET "PlannedStart" = first."StartsAt", "PlannedEnd" = first."EndsAt"
                FROM (
                    SELECT DISTINCT ON ("TaskId") "TaskId", "StartsAt", "EndsAt"
                    FROM task_plannings
                    ORDER BY "TaskId", "StartsAt"
                ) AS first
                WHERE t."Id" = first."TaskId";
                """);

            migrationBuilder.DropTable(
                name: "task_plannings");
        }
    }
}
