using ByteBait.Data.Entities;

namespace ByteBait.Data.Seed;

// Three tiers of each type (S3.5). The tier 1 bait is cheap enough that everyone can buy it after the first level,
// even with five of the cheapest fish. Tiers 2 and 3 are something to save up for on the later lanes,
// where the fish sell for more. The admin can change prices and power later (S3.7).
internal static class EquipmentSeed
{
    public static readonly IReadOnlyList<Equipment> All =
    [
        new() { Id = 1, Type = EquipmentType.Rod, Name = "Carbon Rod", Price = 200, Power = 1 },
        new() { Id = 2, Type = EquipmentType.Bait, Name = "Nightcrawler", Price = 50, Power = 1 },
        new() { Id = 3, Type = EquipmentType.Line, Name = "Braided Line", Price = 150, Power = 1 },

        new() { Id = 4, Type = EquipmentType.Rod, Name = "Boat Rod", Price = 700, Power = 2 },
        new() { Id = 5, Type = EquipmentType.Bait, Name = "Shrimp", Price = 250, Power = 2 },
        new() { Id = 6, Type = EquipmentType.Line, Name = "Fluorocarbon Line", Price = 500, Power = 2 },

        new() { Id = 7, Type = EquipmentType.Rod, Name = "Big Game Rod", Price = 1600, Power = 3 },
        new() { Id = 8, Type = EquipmentType.Bait, Name = "Live Bait", Price = 700, Power = 3 },
        new() { Id = 9, Type = EquipmentType.Line, Name = "Steel Leader", Price = 1200, Power = 3 },
    ];
}
