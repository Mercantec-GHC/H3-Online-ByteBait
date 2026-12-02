using System.ComponentModel.DataAnnotations;
using System.Globalization;
using ByteBait.Data.Entities;

namespace ByteBait.Api.Dtos;

// The catch chances and cast multipliers in the admin panel (S3.7, see docs/api-contract.md, "Admin").
// Saved together, because the rule below is about all of them at once.
public record CatchChancesDto(IReadOnlyList<RarityChanceDto> Rarities, IReadOnlyList<ZoneMultiplierDto> Zones)
{
    public static CatchChancesDto From(IEnumerable<RarityChance> rarities, IEnumerable<ZoneMultiplier> zones) => new(
        rarities.OrderBy(r => r.Rarity)
            .Select(r => new RarityChanceDto(r.Rarity.ToString().ToLowerInvariant(), r.BaseChance, r.Version))
            .ToList(),
        zones.OrderBy(z => z.Zone)
            .Select(z => new ZoneMultiplierDto(z.Zone.ToString().ToLowerInvariant(), z.Multiplier, z.Version))
            .ToList());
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

    // The fish picker gives common fish what is left of 100 %, so rare and legendary together may not be more
    // than 100 % in the best zone (docs/data-model.md). The database can't check it across rows, so it is checked here.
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

        var special = Rarities.Sum(r => r.BaseChance ?? 0);
        var best = Zones.Count == 0 ? 0 : Zones.Max(z => z.Multiplier ?? 0);
        if (special * best > 1 + 1e-9)
        {
            yield return new ValidationResult(
                string.Create(CultureInfo.InvariantCulture,
                    $"Rare and legendary together would be {special * best:0.#%} in the best zone. Keep it at 100 % or less."),
                ["rarities"]);
        }
    }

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
