// The Balance page's JSON (see docs/api-contract.md, "Admin")
using System.ComponentModel.DataAnnotations;
using System.Globalization;

namespace ByteBait.Client.Admin;

// GET and PUT /api/admin/catch-chances use the same body
public sealed record CatchChances(List<RarityChance> Rarities, List<ZoneMultiplier> Zones);

public sealed record RarityChance(string Rarity, double BaseChance, uint Version);

public sealed record ZoneMultiplier(string Zone, double Multiplier, uint Version);

public sealed record AdminEquipment(int Id, string Type, string Name, int Price, uint Version);

public sealed record EquipmentPriceRequest(int Price, uint Version);

public sealed record AdminLevel(int Id, int LaneId, int LaneNumber, string LaneName, int Number, int RequiredFish, uint Version);

public sealed record RequiredFishRequest(int RequiredFish, uint Version);

// The catch chances form. Chances are in percent here (20 = 20 %), the API uses fractions (0.20).
// The rules are the same as the API's, so most mistakes are shown before anything is sent.
public sealed class CatchChancesForm : IValidatableObject
{
    [Range(0, 100, ErrorMessage = "A chance must be between 0 and 100 %.")]
    public double RarePercent { get; set; }

    [Range(0, 100, ErrorMessage = "A chance must be between 0 and 100 %.")]
    public double LegendaryPercent { get; set; }

    [Range(0, 10, ErrorMessage = "A multiplier must be between 0 and 10.")]
    public double Red { get; set; }

    [Range(0, 10, ErrorMessage = "A multiplier must be between 0 and 10.")]
    public double Yellow { get; set; }

    [Range(0, 10, ErrorMessage = "A multiplier must be between 0 and 10.")]
    public double Green { get; set; }

    // The versions the form was opened with, sent back so an old form can't overwrite another admin's save
    private Dictionary<string, uint> versions = [];

    // Rare and legendary in percent for each zone, like the fish picker works them out. Common gets the rest.
    public IEnumerable<(string Zone, double Rare, double Legendary, double Common)> Outcomes =>
        new[] { (Zone: "red", Multiplier: Red), (Zone: "yellow", Multiplier: Yellow), (Zone: "green", Multiplier: Green) }
            .Select(z =>
            {
                var rare = RarePercent * z.Multiplier;
                var legendary = LegendaryPercent * z.Multiplier;
                return (z.Zone, rare, legendary, Math.Max(0, 100 - rare - legendary));
            });

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        var best = Math.Max(Red, Math.Max(Yellow, Green));
        var total = (RarePercent + LegendaryPercent) * best;
        if (total > 100 + 1e-7)
        {
            yield return new ValidationResult(
                string.Create(CultureInfo.InvariantCulture,
                    $"Rare and legendary together would be {total:0.#} % in the best zone. Keep it at 100 % or less."),
                [nameof(RarePercent)]);
        }
    }

    public static CatchChancesForm From(CatchChances chances)
    {
        double Chance(string rarity) => chances.Rarities.Single(r => r.Rarity == rarity).BaseChance;
        double Multiplier(string zone) => chances.Zones.Single(z => z.Zone == zone).Multiplier;

        return new CatchChancesForm
        {
            // Rounded, so 0.05 shows as 5 and not 5.000000000000001
            RarePercent = Math.Round(Chance("rare") * 100, 4),
            LegendaryPercent = Math.Round(Chance("legendary") * 100, 4),
            Red = Multiplier("red"),
            Yellow = Multiplier("yellow"),
            Green = Multiplier("green"),
            versions = chances.Rarities.Select(r => (r.Rarity, r.Version))
                .Concat(chances.Zones.Select(z => (z.Zone, z.Version)))
                .ToDictionary(),
        };
    }

    public CatchChances ToRequest() => new(
        [
            new RarityChance("rare", RarePercent / 100, versions["rare"]),
            new RarityChance("legendary", LegendaryPercent / 100, versions["legendary"]),
        ],
        [
            new ZoneMultiplier("red", Red, versions["red"]),
            new ZoneMultiplier("yellow", Yellow, versions["yellow"]),
            new ZoneMultiplier("green", Green, versions["green"]),
        ]);
}
