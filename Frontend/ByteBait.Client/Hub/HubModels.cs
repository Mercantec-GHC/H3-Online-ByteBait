// The hub endpoints' JSON (see docs/api-contract.md, "Hub")
namespace ByteBait.Client.Hub;

public sealed record HubState(int Money, List<HubFish> Fish, List<HubEquipment> Equipment, HubGear Gear);

public sealed record HubFish(
    int CatchId,
    int SpeciesId,
    string Name,
    string Rarity,
    double WeightKg,
    double LengthCm,
    int LaneNumber,
    DateTime CaughtAt,
    int Price);

public sealed record HubEquipment(int Id, string Type, string Name, int Price, int Power, bool Owned, bool InUse);

public sealed record HubGear(int RodPower, int BaitPower, int LinePower);

internal sealed record SellRequest(List<int> CatchIds);

internal sealed record BuyRequest(int EquipmentId);
