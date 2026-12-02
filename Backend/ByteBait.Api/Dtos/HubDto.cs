using System.ComponentModel.DataAnnotations;
using ByteBait.Api.Game;
using ByteBait.Data.Entities;

namespace ByteBait.Api.Dtos;

// Response body for GET /api/hub, POST /api/hub/sell and POST /api/hub/buy (see docs/api-contract.md, "Hub").
// Fish: the player's caught fish that are neither sold nor in the aquarium, newest first.
// Equipment: everything in the shop, with whether the player owns it and uses it (the best of each type).
// Gear: the power the player fishes with.
public record HubDto(int Money, List<HubFishDto> Fish, List<HubEquipmentDto> Equipment, GearDto Gear);

// Price is what the hub pays for the fish right now
public record HubFishDto(
    int CatchId,
    int SpeciesId,
    string Name,
    string Rarity,
    double WeightKg,
    double LengthCm,
    int LaneNumber,
    DateTime CaughtAt,
    int Price);

public record HubEquipmentDto(int Id, string Type, string Name, int Price, int Power, bool Owned, bool InUse);

// The power of the best rod, bait and line the player owns (0 if none)
public record GearDto(int RodPower, int BaitPower, int LinePower)
{
    public static GearDto From(Gear gear) => new(gear.RodPower, gear.BaitPower, gear.LinePower);
}

// Request body for POST /api/hub/sell
public class SellFishDto
{
    [Required]
    [Length(1, 100, ErrorMessage = "Send between 1 and 100 catch ids.")]
    public List<int>? CatchIds { get; set; }
}

// Request body for POST /api/hub/buy
public class BuyEquipmentDto
{
    [Required]
    [Range(1, int.MaxValue, ErrorMessage = "EquipmentId must be a positive number.")]
    public int? EquipmentId { get; set; }
}

internal static class EquipmentTypeNames
{
    public static string ToApi(this EquipmentType type) => type.ToString().ToLowerInvariant();
}
