// The Statistics page's JSON (GET /api/admin/stats/catches, see docs/api-contract.md, "Statistik")
namespace ByteBait.Client.Admin;

public sealed record CatchStats(List<SpeciesCatchStats> Species, List<ZoneCatchStats> Zones)
{
    // The species added up per lane, in the order the API sorts the species (by lane number)
    public IEnumerable<LaneCatchStats> Lanes =>
        Species
            .GroupBy(s => (s.LaneNumber, s.LaneName))
            .Select(lane => new LaneCatchStats(
                lane.Key.LaneNumber,
                lane.Key.LaneName,
                lane.Sum(s => s.Hooked),
                lane.Sum(s => s.Caught),
                lane.Sum(s => s.Lost)));
}

// Hooked: how often the server picked the species for a cast. Caught and lost: how those fights ended.
public sealed record SpeciesCatchStats(
    int Id,
    int LaneNumber,
    string LaneName,
    string Name,
    string Rarity,
    string Depth,
    int Hooked,
    int Caught,
    int Lost)
{
    public double? CatchRate => FightStats.CatchRate(Caught, Lost);
}

public sealed record LaneCatchStats(int LaneNumber, string LaneName, int Hooked, int Caught, int Lost)
{
    public double? CatchRate => FightStats.CatchRate(Caught, Lost);
}

// How many fish of each rarity casts in the zone hooked
public sealed record ZoneCatchStats(string Zone, int Common, int Rare, int Legendary)
{
    public int Hooked => Common + Rare + Legendary;

    // Each rarity's share of the fish hooked in the zone, in percent, to hold up against the catch chances.
    // Null when nothing has been hooked in the zone yet.
    public (double Common, double Rare, double Legendary)? Percentages =>
        Hooked == 0
            ? null
            : (100.0 * Common / Hooked, 100.0 * Rare / Hooked, 100.0 * Legendary / Hooked);
}

public static class FightStats
{
    // Caught out of the fights that ended, in percent. Unfinished fights don't count either way.
    public static double? CatchRate(int caught, int lost) =>
        caught + lost == 0 ? null : 100.0 * caught / (caught + lost);
}
