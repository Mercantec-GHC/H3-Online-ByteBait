using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ByteBait.Data.Migrations
{
    /// <inheritdoc />
    public partial class BalanceVersions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "zone_multipliers",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);

            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "rarity_chances",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);

            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "levels",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);

            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "equipment",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "xmin",
                table: "zone_multipliers");

            migrationBuilder.DropColumn(
                name: "xmin",
                table: "rarity_chances");

            migrationBuilder.DropColumn(
                name: "xmin",
                table: "levels");

            migrationBuilder.DropColumn(
                name: "xmin",
                table: "equipment");
        }
    }
}
