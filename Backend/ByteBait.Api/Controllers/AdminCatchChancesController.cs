using ByteBait.Api.Dtos;
using ByteBait.Api.Game;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Controllers;

// The chances of rare and legendary fish and the cast zones' multipliers (S3.7). Only for the admin role.
// The fish picker reads them on every cast, so a change counts from the next cast.
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[Route("api/admin/catch-chances")]
public class AdminCatchChancesController(ByteBaitDbContext db) : ControllerBase
{
    // The title of the 409 for a form opened before someone else saved. The admin panel offers to open it again.
    public const string ChancesChangedTitle = "Catch chances have changed";

    [HttpGet]
    public async Task<CatchChancesDto> Get(CancellationToken cancellationToken) => CatchChancesDto.From(
        await db.RarityChances.AsNoTracking().ToListAsync(cancellationToken),
        await db.ZoneMultipliers.AsNoTracking().ToListAsync(cancellationToken),
        await BestBaitScaleAsync(cancellationToken));

    // All five rows in one SaveChanges, so they are saved together or not at all
    [HttpPut]
    public async Task<ActionResult<CatchChancesDto>> Update(SaveCatchChancesDto dto, CancellationToken cancellationToken)
    {
        // The body is already checked here ([ApiController]), so every rarity and zone is there once
        var bestBaitScale = await BestBaitScaleAsync(cancellationToken);
        var highest = dto.HighestChance(bestBaitScale);
        if (highest > 1 + 1e-9)
        {
            ModelState.AddModelError("rarities", SaveCatchChancesDto.TooHighMessage(highest, bestBaitScale));
            return ValidationProblem(ModelState);
        }

        var rarities = await db.RarityChances.ToListAsync(cancellationToken);
        var zones = await db.ZoneMultipliers.ToListAsync(cancellationToken);

        foreach (var sent in dto.Rarities!)
        {
            var row = rarities.Single(r => r.Rarity == Enum.Parse<Rarity>(sent.Rarity!, ignoreCase: true));
            db.Entry(row).Property(r => r.Version).OriginalValue = sent.Version!.Value;
            row.BaseChance = sent.BaseChance!.Value;
        }

        foreach (var sent in dto.Zones!)
        {
            var row = zones.Single(z => z.Zone == Enum.Parse<CastZone>(sent.Zone!, ignoreCase: true));
            db.Entry(row).Property(z => z.Version).OriginalValue = sent.Version!.Value;
            row.Multiplier = sent.Multiplier!.Value;
        }

        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: ChancesChangedTitle,
                detail: "Another admin saved the catch chances after you opened them. Open them again to see their change.");
        }

        return CatchChancesDto.From(rarities, zones, bestBaitScale);
    }

    // How much the best bait in the shop raises rare and legendary chances, worked out like for a player (Gear).
    // 1.0 when the shop sells no bait.
    private async Task<double> BestBaitScaleAsync(CancellationToken cancellationToken)
    {
        var bestBait = await db.Equipment
            .Where(e => e.Type == EquipmentType.Bait)
            .MaxAsync(e => (int?)e.Power, cancellationToken) ?? 0;

        return new Gear(RodPower: 0, BaitPower: bestBait, LinePower: 0).RarityScale;
    }
}
