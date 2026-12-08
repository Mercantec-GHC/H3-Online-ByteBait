// Reads the signed-in player's lanes from GET /api/lanes. A level ID belongs to
// the database. The parent lane's number selects the scene and its ID selects the weather.
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Client.Api;

namespace ByteBait.Client.Lanes;

public sealed class PlayerLane
{
    public required int Id { get; init; }
    public required int Number { get; init; }
    public required string Name { get; init; }
    public required string City { get; init; }
    public required bool Unlocked { get; init; }
    public required List<PlayerLaneLevel> Levels { get; init; }

    // Both the home thumbnail and the game use the same key in fishing-scenes.js.
    internal string SceneKey => Number switch
    {
        1 => "nordborg",
        2 => "silkeborg",
        3 => "ringkobing",
        4 => "vejle",
        _ => "plain"
    };
}

public sealed class PlayerLaneLevel
{
    public required int Id { get; init; }
    public required int Number { get; init; }
    public required int RequiredFish { get; init; }
    public required int CaughtFish { get; init; }
    public required bool Completed { get; init; }
    public required bool Unlocked { get; init; }
}

// Only the observation fields used by the game page. A missing flag must not look like night or fresh weather.
public sealed class LaneWeather
{
    public required int LaneId { get; init; }
    public required string City { get; init; }
    public required bool IsDay { get; init; }
    public required DateTimeOffset ObservedAt { get; init; }
    public required bool Stale { get; init; }
    public required SceneWeatherEffects Effects { get; init; }
}

public sealed class SceneWeatherEffects
{
    public double? GreenZoneScale { get; init; }
    public required bool Rain { get; init; }
    public required bool Windy { get; init; }
    public required bool Storm { get; init; }
}

public sealed class LaneClient(HttpClient http)
{
    // Let the page distinguish an absent level in a valid list from an unreadable response.
    public async Task<List<PlayerLane>> GetAsync(CancellationToken cancellationToken)
    {
        var lanes = await http.GetFromJsonAsync("api/lanes", ApiJsonContext.Default.ListPlayerLane, cancellationToken);
        if (lanes is null || lanes.Any(lane => lane is null || lane.Id <= 0 || lane.Number <= 0
            || string.IsNullOrWhiteSpace(lane.Name) || string.IsNullOrWhiteSpace(lane.City) || lane.Levels is null
            || lane.Levels.Any(level => level is null || level.Id <= 0 || level.Number <= 0
                || level.RequiredFish <= 0 || level.CaughtFish < 0)))
        {
            throw new JsonException("Invalid lane or level in the lanes response.");
        }
        return lanes;
    }

    public async Task<LaneWeather> GetWeatherAsync(PlayerLane lane, CancellationToken cancellationToken)
    {
        var weather = await http.GetFromJsonAsync($"api/lanes/{lane.Id}/weather",
            ApiJsonContext.Default.LaneWeather, cancellationToken);
        if (weather?.Effects is null || weather.LaneId != lane.Id || weather.City != lane.City || weather.ObservedAt == default)
            throw new JsonException("Invalid weather observation for this lane.");
        return weather;
    }
}
