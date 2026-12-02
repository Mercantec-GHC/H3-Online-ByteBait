using System.ComponentModel.DataAnnotations;

namespace ByteBait.Api.Dtos;

// The aquarium (S3.6, see docs/api-contract.md, "Akvarium")

// A caught fish: what it is, how big, where and when
public record AquariumFishDto(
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

// The player's own aquarium. CanKeep is the caught fish that aren't sold or in the aquarium yet.
// ShareCode is null until the player shares the aquarium.
public record AquariumDto(IReadOnlyList<AquariumFishDto> Fish, IReadOnlyList<AquariumFishDto> CanKeep, string? ShareCode);

// Someone else's aquarium, opened with their share code
public record SharedAquariumDto(string UserName, IReadOnlyList<AquariumFishDto> Fish);

public record AquariumShareDto(string ShareCode);

// Request body for POST /api/aquarium
public class KeepFishDto
{
    [Required]
    public int? CatchId { get; set; }
}
