using ByteBait.Api.Dtos;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Controllers;

// How many fish each level requires (S3.7). Only for the admin role.
// Progress is counted from the player's catches, so a change counts straight away, also for levels already started.
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[Route("api/admin/levels")]
public class AdminLevelsController(ByteBaitDbContext db) : ControllerBase
{
    // The title of the 409 for a form opened before someone else saved
    public const string LevelChangedTitle = "Level has changed";

    [HttpGet]
    public async Task<IEnumerable<AdminLevelDto>> List(CancellationToken cancellationToken) =>
        await db.Levels
            .AsNoTracking()
            .OrderBy(l => l.Lane.Number).ThenBy(l => l.Number)
            .Select(l => new AdminLevelDto(l.Id, l.LaneId, l.Lane.Number, l.Lane.Name, l.Number, l.RequiredFish, l.Version))
            .ToListAsync(cancellationToken);

    [HttpPut("{id:int}")]
    public async Task<ActionResult<AdminLevelDto>> Update(int id, SaveLevelDto dto, CancellationToken cancellationToken)
    {
        var level = await db.Levels.Include(l => l.Lane).SingleOrDefaultAsync(l => l.Id == id, cancellationToken);
        if (level is null)
        {
            return Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "Level not found",
                detail: $"There is no level with id {id}.");
        }

        // Saved as "UPDATE ... WHERE xmin = <version>", so a form opened before another admin saved changes nothing
        db.Entry(level).Property(l => l.Version).OriginalValue = dto.Version!.Value;
        level.RequiredFish = dto.RequiredFish!.Value;

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: LevelChangedTitle,
                detail: $"Another admin saved level {level.Number} on {level.Lane.Name} after you opened it. Open it again to see their change.");
        }

        return new AdminLevelDto(
            level.Id, level.LaneId, level.Lane.Number, level.Lane.Name, level.Number, level.RequiredFish, level.Version);
    }
}
