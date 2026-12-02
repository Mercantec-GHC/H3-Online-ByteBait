// The aquarium's JSON (see docs/api-contract.md, "Akvarium")
namespace ByteBait.Client.Aquarium;

public sealed record AquariumFish(
    int CatchId,
    int SpeciesId,
    string Name,
    string Rarity,
    double WeightKg,
    double LengthCm,
    int LaneNumber,
    string LaneName,
    int LevelNumber,
    DateTime CaughtAt);

// The player's own aquarium. CanKeep is the caught fish that can still be kept. ShareCode is null until shared.
public sealed record PlayerAquarium(List<AquariumFish> Fish, List<AquariumFish> CanKeep, string? ShareCode);

public sealed record SharedAquarium(string UserName, List<AquariumFish> Fish);

public sealed record AquariumShare(string ShareCode);

public sealed record KeepFishRequest(int CatchId);
