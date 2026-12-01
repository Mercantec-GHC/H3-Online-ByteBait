using ByteBait.Api.Dtos;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Controllers;

// The prices of the equipment sold in the hub (S3.7). Only for the admin role.
// A new price only counts for new purchases.
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[Route("api/admin/equipment")]
public class AdminEquipmentController(ByteBaitDbContext db) : ControllerBase
{
    // The title of the 409 for a form opened before someone else saved
    public const string EquipmentChangedTitle = "Equipment has changed";

    // Sorted by type, then name. The enum is stored as text, so it is sorted here and not in the database.
    [HttpGet]
    public async Task<IEnumerable<AdminEquipmentDto>> List(CancellationToken cancellationToken)
    {
        var equipment = await db.Equipment.AsNoTracking().ToListAsync(cancellationToken);
        return equipment.OrderBy(e => e.Type).ThenBy(e => e.Name).Select(ToDto);
    }

    [HttpPut("{id:int}")]
    public async Task<ActionResult<AdminEquipmentDto>> UpdatePrice(
        int id, SaveEquipmentPriceDto dto, CancellationToken cancellationToken)
    {
        var equipment = await db.Equipment.SingleOrDefaultAsync(e => e.Id == id, cancellationToken);
        if (equipment is null)
        {
            return Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "Equipment not found",
                detail: $"There is no equipment with id {id}.");
        }

        // Saved as "UPDATE ... WHERE xmin = <version>", so a form opened before another admin saved changes nothing
        db.Entry(equipment).Property(e => e.Version).OriginalValue = dto.Version!.Value;
        equipment.Price = dto.Price!.Value;

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: EquipmentChangedTitle,
                detail: $"Another admin saved {equipment.Name} after you opened it. Open it again to see their change.");
        }

        return ToDto(equipment);
    }

    private static AdminEquipmentDto ToDto(Equipment equipment) => new(
        equipment.Id,
        equipment.Type.ToString().ToLowerInvariant(),
        equipment.Name,
        equipment.Price,
        equipment.Version);
}
