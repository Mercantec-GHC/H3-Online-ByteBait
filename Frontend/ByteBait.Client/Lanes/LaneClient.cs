// Reads the signed-in player's lanes from GET /api/lanes. A level ID belongs to
// the database, while the parent lane's number identifies the fishing spot.
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Client.Api;

namespace ByteBait.Client.Lanes;

public sealed class PlayerLane
{
    public required int Number { get; init; }
    public required bool Unlocked { get; init; }
    public required List<PlayerLaneLevel> Levels { get; init; }
}

public sealed class PlayerLaneLevel
{
    public required int Id { get; init; }
    public required bool Unlocked { get; init; }
}

public sealed class LaneClient(HttpClient http)
{
    // Let the page distinguish an absent level in a valid list from an unreadable response.
    public async Task<List<PlayerLane>> GetAsync(CancellationToken cancellationToken)
    {
        var lanes = await http.GetFromJsonAsync("api/lanes", ApiJsonContext.Default.ListPlayerLane, cancellationToken);
        if (lanes is null || lanes.Any(lane => lane is null || lane.Number <= 0 || lane.Levels is null
            || lane.Levels.Any(level => level is null || level.Id <= 0)))
        {
            throw new JsonException("Invalid lane or level in the lanes response.");
        }
        return lanes;
    }
}
