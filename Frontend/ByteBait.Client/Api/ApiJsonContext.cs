// JSON exchanged by the browser client, including the player's lanes and levels.
// Generated at build time, so it still works in the trimmed WebAssembly client.
using System.Text.Json;
using System.Text.Json.Serialization;
using ByteBait.Client.Accounts;
using ByteBait.Client.Admin;
using ByteBait.Client.Aquarium;
using ByteBait.Client.Hub;
using ByteBait.Client.Lanes;
using ByteBait.Client.Opla;

namespace ByteBait.Client.Api;

// The error responses from the API (ProblemDetails)
internal sealed record Problem(string? Title, string? Detail, Dictionary<string, string[]>? Errors);

internal sealed record AntiforgeryTokenResponse(string Token);

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web)]
[JsonSerializable(typeof(Problem))]
[JsonSerializable(typeof(AntiforgeryTokenResponse))]
[JsonSerializable(typeof(Player))]
[JsonSerializable(typeof(AccountForm))]
[JsonSerializable(typeof(List<Species>))]
[JsonSerializable(typeof(Species))]
[JsonSerializable(typeof(List<AdminLane>))]
[JsonSerializable(typeof(List<PlayerLane>))]
[JsonSerializable(typeof(LaneWeather))]
[JsonSerializable(typeof(SpeciesForm))]
[JsonSerializable(typeof(HubState))]
[JsonSerializable(typeof(SellRequest))]
[JsonSerializable(typeof(BuyRequest))]
[JsonSerializable(typeof(CatchChances))]
[JsonSerializable(typeof(List<AdminEquipment>))]
[JsonSerializable(typeof(EquipmentPriceRequest))]
[JsonSerializable(typeof(List<AdminLevel>))]
[JsonSerializable(typeof(RequiredFishRequest))]
[JsonSerializable(typeof(CatchStats))]
[JsonSerializable(typeof(PlayerAquarium))]
[JsonSerializable(typeof(SharedAquarium))]
[JsonSerializable(typeof(AquariumShare))]
[JsonSerializable(typeof(KeepFishRequest))]
[JsonSerializable(typeof(OplaTokenStatus))]
[JsonSerializable(typeof(OplaToken))]
internal partial class ApiJsonContext : JsonSerializerContext { }
