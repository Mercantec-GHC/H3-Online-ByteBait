using ByteBait.Api.Dtos;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Aquarium;

// The queries the aquarium endpoints share, so the player's own page and a shared one show the same fish
public static class AquariumFish
{
    // A player's caught fish that still exist: caught on a level, with a species, and not sold
    public static IQueryable<Catch> CaughtBy(this ByteBaitDbContext db, Guid playerId) =>
        db.Catches.Where(c => c.Cast.PlayerId == playerId
                              && c.Result == CatchResult.Caught
                              && c.SoldAt == null
                              && c.Cast.FishSpecies != null
                              && c.Cast.Level != null);

    // Newest first. The rarity is turned into text after the query, since the column already has a converter.
    public static async Task<List<AquariumFishDto>> ToFishAsync(this IQueryable<Catch> catches, CancellationToken cancellationToken)
    {
        var rows = await catches
            .OrderByDescending(c => c.ResolvedAt)
            .ThenByDescending(c => c.Id)
            .Select(c => new
            {
                c.Id,
                Species = c.Cast.FishSpecies!,
                WeightKg = c.Cast.WeightKg!.Value,
                LengthCm = c.Cast.LengthCm!.Value,
                LaneNumber = c.Cast.Level!.Lane.Number,
                LaneName = c.Cast.Level.Lane.Name,
                LevelNumber = c.Cast.Level.Number,
                c.ResolvedAt,
            })
            .AsNoTracking()
            .ToListAsync(cancellationToken);

        return rows.Select(r => new AquariumFishDto(
            r.Id,
            r.Species.Id,
            r.Species.Name,
            r.Species.Rarity.ToString().ToLowerInvariant(),
            r.WeightKg,
            r.LengthCm,
            r.LaneNumber,
            r.LaneName,
            r.LevelNumber,
            r.ResolvedAt)).ToList();
    }
}
