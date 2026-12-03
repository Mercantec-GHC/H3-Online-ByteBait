using ByteBait.Api.Dtos;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Controllers;

// How often each fish is caught (S3.8). Only for the admin role.
// Nothing is stored for it: the numbers are counted from casts and catches every time (docs/data-model.md).
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[Route("api/admin/stats")]
public class AdminStatsController(ByteBaitDbContext db) : ControllerBase
{
    [HttpGet("catches")]
    public async Task<CatchStatsDto> Catches(CancellationToken cancellationToken)
    {
        // Every species, also those nobody has hooked yet, with the counts as subqueries in one SQL statement
        var species = await db.FishSpecies
            .AsNoTracking()
            .Select(s => new
            {
                s.Id,
                LaneNumber = s.Lane.Number,
                LaneName = s.Lane.Name,
                s.Name,
                s.Rarity,
                s.Depth,
                Hooked = db.Casts.Count(c => c.FishSpeciesId == s.Id),
                Caught = db.Catches.Count(c => c.Cast.FishSpeciesId == s.Id && c.Result == CatchResult.Caught),
                Lost = db.Catches.Count(c => c.Cast.FishSpeciesId == s.Id && c.Result == CatchResult.Lost),
            })
            .ToListAsync(cancellationToken);

        // Grouped by the species' rarity now: if the admin has changed a rarity, its old casts count under the new one
        var zones = await db.Casts
            .AsNoTracking()
            .Where(c => c.FishSpecies != null)
            .GroupBy(c => new { c.Zone, c.FishSpecies!.Rarity })
            .Select(g => new { g.Key.Zone, g.Key.Rarity, Hooked = g.Count() })
            .ToListAsync(cancellationToken);

        // Sorted here and not in SQL: the enums are stored as text, so SQL would sort "legendary" before "rare"
        return new CatchStatsDto(
            species
                .OrderBy(s => s.LaneNumber).ThenBy(s => s.Depth).ThenBy(s => s.Rarity).ThenBy(s => s.Name)
                .Select(s => new SpeciesCatchStatsDto(
                    s.Id,
                    s.LaneNumber,
                    s.LaneName,
                    s.Name,
                    s.Rarity.ToString().ToLowerInvariant(),
                    s.Depth.ToString().ToLowerInvariant(),
                    s.Hooked,
                    s.Caught,
                    s.Lost))
                .ToList(),
            ZoneCatchStatsDto.From(zones.Select(z => (z.Zone, z.Rarity, z.Hooked))));
    }
}
