using System.ComponentModel.DataAnnotations;
using System.Globalization;
using ByteBait.Data.Entities;

namespace ByteBait.Api.Dtos;

// The catch chances and cast multipliers in the admin panel (S3.7, see docs/api-contract.md, "Admin").
// Saved together, because the 100 % rule is about all of them at once.
// BestBaitScale is how much the best bait in the shop raises the chances (S3.5), e.g. 1.75, so the panel can show it.
public record CatchChancesDto(IReadOnlyList<RarityChanceDto> Rarities, IReadOnlyList<ZoneMultiplierDto> Zones, double BestBaitScale)
{
    public static CatchChancesDto From(IEnumerable<RarityChance> rarities, IEnumerable<ZoneMultiplier> zones, double bestBaitScale) => new(
        rarities.OrderBy(r => r.Rarity)
            .Select(r => new RarityChanceDto(r.Rarity.ToString().ToLowerInvariant(), r.BaseChance, r.Version))
            .ToList(),
        zones.OrderBy(z => z.Zone)
            .Select(z => new ZoneMultiplierDto(z.Zone.ToString().ToLowerInvariant(), z.Multiplier, z.Version))
            .ToList(),
        bestBaitScale);
}

public record RarityChanceDto(string Rarity, double BaseChance, uint Version);

public record ZoneMultiplierDto(string Zone, double Multiplier, uint Version);

// Request body for PUT /api/admin/catch-chances: every row, each with the version the form was opened with
public class SaveCatchChancesDto : IValidatableObject
{
    public static readonly string[] AllRarities = ["rare", "legendary"];
    public static readonly string[] AllZones = ["red", "yellow", "green"];

    [Required]
    public List<SaveRarityChanceDto>? Rarities { get; set; }

    [Required]
    public List<SaveZoneMultiplierDto>? Zones { get; set; }

    // Every rarity and zone exactly once. The 100 % rule needs the best bait from the database,
    // so it is checked in AdminCatchChancesController with HighestChance.
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Rarities is null || Zones is null)
        {
            yield break;
        }

        if (!SameSet(Rarities.Select(r => r.Rarity), AllRarities))
        {
            yield return new ValidationResult("Send exactly one rare and one legendary chance.", ["rarities"]);
        }

        if (!SameSet(Zones.Select(z => z.Zone), AllZones))
        {
            yield return new ValidationResult("Send exactly one multiplier for red, yellow and green.", ["zones"]);
        }
    }

    // Rare and legendary together for a player in the best zone with the best bait. The fish picker gives common fish
    // what is left of 100 %, so this may not pass 100 % (docs/data-model.md).
    public double HighestChance(double bestBaitScale) =>
        Rarities!.Sum(r => r.BaseChance!.Value) * Zones!.Max(z => z.Multiplier!.Value) * bestBaitScale;

    public static string TooHighMessage(double chance, double bestBaitScale) => string.Create(CultureInfo.InvariantCulture,
        $"Rare and legendary together would be {chance:0.#%} in the best zone with the best bait (×{bestBaitScale:0.##}). Keep it at 100 % or less.");

    private static bool SameSet(IEnumerable<string?> sent, string[] expected)
    {
        var list = sent.ToList();
        return list.Count == expected.Length && expected.All(list.Contains);
    }
}

public class SaveRarityChanceDto
{
    [Required]
    [AllowedValues("rare", "legendary", ErrorMessage = "Rarity must be 'rare' or 'legendary'.")]
    public string? Rarity { get; set; }

    // 0.20 = 20 %
    [Required]
    [Range(0.0, 1.0, ErrorMessage = "A chance must be between 0 and 1.")]
    public double? BaseChance { get; set; }

    [Required]
    public uint? Version { get; set; }
}

public class SaveZoneMultiplierDto
{
    [Required]
    [AllowedValues("red", "yellow", "green", ErrorMessage = "Zone must be 'red', 'yellow' or 'green'.")]
    public string? Zone { get; set; }

    [Required]
    [Range(0.0, 10.0, ErrorMessage = "A multiplier must be between 0 and 10.")]
    public double? Multiplier { get; set; }

    [Required]
    public uint? Version { get; set; }
}
