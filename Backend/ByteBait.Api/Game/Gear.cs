using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Game;

// The equipment a player fishes with: the power of the best rod, bait and line they own (0 if none).
// What each power does (S3.5, BESLUTNING Bjarke):
// - Rod: bigger fish. Each power leans the size towards the species' max, half as much as a storm.
// - Bait: +25 % chance of rare and legendary fish per power.
// - Line: the fish pulls 20 % weaker in the fight per power (never below 20 % of its pull).
// The server uses the rod and the bait when it picks the fish. The game uses the line in the fight.
public record Gear(int RodPower, int BaitPower, int LinePower)
{
    public const double RodSizePerPower = 0.5;
    public const double BaitRarityPerPower = 0.25;
    public const double LinePullPerPower = 0.2;
    public const double MinPull = 0.2;

    public static readonly Gear None = new(0, 0, 0);

    // Multiplies the zone's multiplier for rare and legendary fish
    public double RarityScale => 1 + BaitRarityPerPower * BaitPower;

    // Multiplies how hard the fish pulls in the fight
    public double PullScale => Math.Max(MinPull, 1 - LinePullPerPower * LinePower);

    // The best item of each type, from the equipment the player owns
    public static Gear From(IEnumerable<Equipment> owned)
    {
        var best = owned.GroupBy(e => e.Type).ToDictionary(g => g.Key, g => g.Max(e => e.Power));
        return new Gear(
            best.GetValueOrDefault(EquipmentType.Rod),
            best.GetValueOrDefault(EquipmentType.Bait),
            best.GetValueOrDefault(EquipmentType.Line));
    }
}

public static class PlayerGear
{
    // The gear the player fishes with right now, from the equipment they own
    public static async Task<Gear> LoadAsync(ByteBaitDbContext db, Guid playerId, CancellationToken cancellationToken)
    {
        var owned = await db.PlayerEquipment
            .Where(pe => pe.PlayerId == playerId)
            .Select(pe => pe.Equipment)
            .ToListAsync(cancellationToken);

        return Gear.From(owned);
    }
}
