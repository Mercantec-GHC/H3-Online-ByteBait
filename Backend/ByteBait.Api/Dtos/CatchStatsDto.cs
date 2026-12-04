using ByteBait.Data.Entities;

namespace ByteBait.Api.Dtos;

// GET /api/admin/stats/catches (S3.8, see docs/api-contract.md, "Statistik"): how often each fish is caught,
// so the admin can see whether the balancing works

public record CatchStatsDto(IReadOnlyList<SpeciesCatchStatsDto> Species, IReadOnlyList<ZoneCatchStatsDto> Zones);

// Hooked: casts where the server picked this species. Caught and Lost: how the fights ended.
// Hooked minus the two is fights that were never finished, e.g. the browser was closed.
public record SpeciesCatchStatsDto(
    int Id,
    int LaneNumber,
    string LaneName,
    string Name,
    string Rarity,
    string Depth,
    int Hooked,
    int Caught,
    int Lost);

// How many fish of each rarity were hooked by casts in the zone, to hold up against the catch chances
public record ZoneCatchStatsDto(string Zone, int Common, int Rare, int Legendary)
{
    // One row per zone, also for a zone nobody has cast in yet, in the order red, yellow, green
    public static List<ZoneCatchStatsDto> From(IEnumerable<(CastZone Zone, Rarity Rarity, int Hooked)> counts)
    {
        var hooked = counts.ToDictionary(c => (c.Zone, c.Rarity), c => c.Hooked);
        int Count(CastZone zone, Rarity rarity) => hooked.GetValueOrDefault((zone, rarity));

        return Enum.GetValues<CastZone>()
            .Select(zone => new ZoneCatchStatsDto(
                zone.ToString().ToLowerInvariant(),
                Count(zone, Rarity.Common),
                Count(zone, Rarity.Rare),
                Count(zone, Rarity.Legendary)))
            .ToList();
    }
}
