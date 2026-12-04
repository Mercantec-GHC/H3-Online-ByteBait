using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace ByteBait.Data.Migrations
{
    /// <inheritdoc />
    public partial class EquipmentTiers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.InsertData(
                table: "equipment",
                columns: new[] { "id", "name", "power", "price", "type" },
                values: new object[,]
                {
                    { 4, "Boat Rod", 2, 700, "rod" },
                    { 5, "Shrimp", 2, 250, "bait" },
                    { 6, "Fluorocarbon Line", 2, 500, "line" },
                    { 7, "Big Game Rod", 3, 1600, "rod" },
                    { 8, "Live Bait", 3, 700, "bait" },
                    { 9, "Steel Leader", 3, 1200, "line" }
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DeleteData(
                table: "equipment",
                keyColumn: "id",
                keyValue: 4);

            migrationBuilder.DeleteData(
                table: "equipment",
                keyColumn: "id",
                keyValue: 5);

            migrationBuilder.DeleteData(
                table: "equipment",
                keyColumn: "id",
                keyValue: 6);

            migrationBuilder.DeleteData(
                table: "equipment",
                keyColumn: "id",
                keyValue: 7);

            migrationBuilder.DeleteData(
                table: "equipment",
                keyColumn: "id",
                keyValue: 8);

            migrationBuilder.DeleteData(
                table: "equipment",
                keyColumn: "id",
                keyValue: 9);
        }
    }
}
