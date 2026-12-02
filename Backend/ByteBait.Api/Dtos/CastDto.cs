using ByteBait.Api.Game;
using ByteBait.Api.Weather;
using ByteBait.Data.Entities;

namespace ByteBait.Api.Dtos;

// The fish the cast hooked, picked by the server (S2.8). The game knows it before hooking and the fight.
public record FishDto(int SpeciesId, string Name, string Rarity, double WeightKg, double LengthCm);

// Response body for POST /api/casts (see docs/api-contract.md).
// LevelId, Fish, WeatherEffects and Gear are null for a cast without a level (sprint 1). Fish is also null if the lane
// has no species yet. WeatherEffects (S3.4) and Gear (S3.5) are what the fish was picked with, so the fight uses the same.
public record CastDto(
    int Id,
    string Zone,
    double Strength,
    DateTime CastAt,
    DateTime CreatedAt,
    int? LevelId,
    FishDto? Fish,
    WeatherEffects? WeatherEffects,
    CastGearDto? Gear)
{
    public static CastDto From(Cast cast, WeatherEffects? weatherEffects = null, Gear? gear = null) => new(
        cast.Id,
        cast.Zone.ToString().ToLowerInvariant(),
        cast.Strength,
        cast.CastAt,
        cast.CreatedAt,
        cast.LevelId,
        cast.FishSpecies is { } species && cast.WeightKg is { } weight && cast.LengthCm is { } length
            ? new FishDto(species.Id, species.Name, species.Rarity.ToString().ToLowerInvariant(), weight, length)
            : null,
        weatherEffects,
        gear is null ? null : CastGearDto.From(gear, weatherEffects ?? WeatherEffects.None));
}

// The gear the cast was made with (S3.5). FightStrength is how hard the fish pulls in the fight:
// the storm makes it harder and the line weaker (weatherEffects.fightStrength × the line's pull).
public record CastGearDto(int RodPower, int BaitPower, int LinePower, double FightStrength)
{
    public static CastGearDto From(Gear gear, WeatherEffects weather) => new(
        gear.RodPower,
        gear.BaitPower,
        gear.LinePower,
        Math.Round(weather.FightStrength * gear.PullScale, 3));
}
