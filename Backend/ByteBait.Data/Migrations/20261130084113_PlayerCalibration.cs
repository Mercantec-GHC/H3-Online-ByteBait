using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ByteBait.Data.Migrations
{
    /// <inheritdoc />
    public partial class PlayerCalibration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "player_calibrations",
                columns: table => new
                {
                    player_id = table.Column<Guid>(type: "uuid", nullable: false),
                    grip = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    rest_x = table.Column<double>(type: "double precision", nullable: false),
                    rest_y = table.Column<double>(type: "double precision", nullable: false),
                    rest_z = table.Column<double>(type: "double precision", nullable: false),
                    right_x = table.Column<double>(type: "double precision", nullable: false),
                    right_y = table.Column<double>(type: "double precision", nullable: false),
                    right_z = table.Column<double>(type: "double precision", nullable: false),
                    hook_g = table.Column<double>(type: "double precision", nullable: false),
                    yank_g = table.Column<double>(type: "double precision", nullable: false),
                    right_g = table.Column<double>(type: "double precision", nullable: false),
                    left_g = table.Column<double>(type: "double precision", nullable: false),
                    side_up_g = table.Column<double>(type: "double precision", nullable: false),
                    calibrated_at = table.Column<DateTime>(type: "timestamp with time zone", nullable: false, defaultValueSql: "now()")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_player_calibrations", x => x.player_id);
                    table.CheckConstraint("ck_player_calibrations_grip", "grip IN ('horizontal', 'vertical')");
                    table.CheckConstraint("ck_player_calibrations_limits_positive", "hook_g > 0 AND yank_g > 0 AND right_g > 0 AND left_g > 0");
                    table.CheckConstraint("ck_player_calibrations_yank_above_hook", "yank_g > hook_g");
                    table.ForeignKey(
                        name: "fk_player_calibrations_players_player_id",
                        column: x => x.player_id,
                        principalTable: "players",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "player_calibrations");
        }
    }
}
