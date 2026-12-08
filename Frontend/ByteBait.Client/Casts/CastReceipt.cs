// The receipt supplies the float timing for this cast and the fish and pull strength for its fight.
namespace ByteBait.Client.Casts;

public sealed record ServerFish(int SpeciesId, string Name, string Rarity, double WeightKg, double LengthCm);

public sealed record HookedCast(int CastId, int LevelId, ServerFish Fish, double FightStrength);

internal sealed record CastGear(double FightStrength);

internal sealed record CastWeatherEffects(double? BiteWaitScale, double? BiteWindowScale);

internal sealed record CastReceipt(int Id, int? LevelId, ServerFish? Fish, CastGear? Gear, CastWeatherEffects? WeatherEffects)
{
    // A 201 also covers legacy casts and levels with no species. Only a complete fish can enter the fight.
    public HookedCast? ForLevel(int expectedLevelId)
    {
        // Older receipts omit gear. When present, its strength already combines weather and line.
        double fightStrength = Gear?.FightStrength ?? 1.0;
        return Id > 0 && LevelId == expectedLevelId && Fish is { SpeciesId: > 0, WeightKg: > 0, LengthCm: > 0 }
            && !string.IsNullOrWhiteSpace(Fish.Name) && Fish.Rarity is "common" or "rare" or "legendary"
            && double.IsFinite(Fish.WeightKg) && double.IsFinite(Fish.LengthCm)
            && fightStrength > 0 && double.IsFinite(fightStrength)
            ? new HookedCast(Id, expectedLevelId, Fish, fightStrength)
            : null;
    }
}
