// The JSON the client reads and writes for accounts, the admin panel, the hub, the aquarium and the Oplà on WiFi.
// Generated at build time, so it still works in the trimmed WebAssembly client.
using System.Text.Json;
using System.Text.Json.Serialization;
using ByteBait.Client.Accounts;
using ByteBait.Client.Admin;
using ByteBait.Client.Aquarium;
using ByteBait.Client.Hub;
using ByteBait.Client.Opla;
using ByteBait.Client.Weather;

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
[JsonSerializable(typeof(List<AdminLaneWeather>))]
[JsonSerializable(typeof(WeatherOverrideRequest))]
[JsonSerializable(typeof(LaneWeather))]
internal partial class ApiJsonContext : JsonSerializerContext { }
