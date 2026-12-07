// Reads the signed-in player's lanes from GET /api/lanes. A level ID belongs to
// the database, while the parent lane's number identifies the fishing spot.
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Client.Api;

namespace ByteBait.Client.Lanes;

public sealed class PlayerLane
{
    public required int Number { get; init; }
    public required string Name { get; init; }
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

    // Continue the first unfinished level. A fully cleared spot can be replayed from the start.
    internal PlayerLaneLevel? EntryLevel()
    {
        if (!Unlocked) return null;
        var replay = Levels.All(level => level.Completed);
        return Levels.Where(level => level.Unlocked && (replay || !level.Completed))
            .MinBy(level => level.Number);
    }
}

public sealed class PlayerLaneLevel
{
    public required int Id { get; init; }
    public required int Number { get; init; }
    public required bool Completed { get; init; }
    public required bool Unlocked { get; init; }
}

public sealed class LaneClient(HttpClient http)
{
    // Let the page distinguish an absent level in a valid list from an unreadable response.
    public async Task<List<PlayerLane>> GetAsync(CancellationToken cancellationToken)
    {
        var lanes = await http.GetFromJsonAsync("api/lanes", ApiJsonContext.Default.ListPlayerLane, cancellationToken);
        if (lanes is null || lanes.Any(lane => lane is null || lane.Number <= 0
            || string.IsNullOrWhiteSpace(lane.Name) || lane.Levels is null
            || lane.Levels.Any(level => level is null || level.Id <= 0 || level.Number <= 0)))
        {
            throw new JsonException("Invalid lane or level in the lanes response.");
        }
        return lanes;
    }
}
