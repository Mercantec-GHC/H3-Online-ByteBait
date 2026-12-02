using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ByteBait.Data.Migrations
{
    /// <inheritdoc />
    public partial class OplaToken : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "opla_token_created_at",
                table: "players",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "opla_token_hash",
                table: "players",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ix_players_opla_token_hash",
                table: "players",
                column: "opla_token_hash",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_players_opla_token_hash",
                table: "players");

            migrationBuilder.DropColumn(
                name: "opla_token_created_at",
                table: "players");

            migrationBuilder.DropColumn(
                name: "opla_token_hash",
                table: "players");
        }
    }
}
