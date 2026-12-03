using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Game;

// A level and how far the player is on it. Progress isn't stored: it is counted from the player's caught fish
// on the level (docs/data-model.md), so a level the admin makes harder can be uncleared again.
public record LevelState(int LevelId, int LaneId, int LaneNumber, int LevelNumber, int RequiredFish, int CaughtFish)
{
    public bool Completed => CaughtFish >= RequiredFish;
}

// Which levels the player may play (S3.2). BESLUTNING (Bjarke, S3.2): step by step.
// - A lane is locked until the lane with the number just before it is cleared (all its levels).
//   A lane without a lane just before it (lane 1) is open.
// - On an open lane, a level is locked until the level with the number just before it is cleared.
//   Level 1 is open.
// Pure logic without the database, so the rules can be checked in isolation.
public static class Progression
{
    // The 409 for a locked level, the same from POST /api/levels/{id}/start and POST /api/casts
    public const string LockedTitle = "Level is locked";

    public static string LockedDetail(int levelId) =>
        $"Level {levelId} is locked. Clear the level before it, or the lane before it, first.";

    // Lane number → are all its levels cleared
    public static IReadOnlyDictionary<int, bool> ClearedLanes(IReadOnlyCollection<LevelState> levels) =>
        levels
            .GroupBy(l => l.LaneNumber)
            .ToDictionary(g => g.Key, g => g.All(l => l.Completed));

    public static IReadOnlySet<int> UnlockedLevelIds(IReadOnlyCollection<LevelState> levels)
    {
        var laneCleared = ClearedLanes(levels);

        // (lane number, level number) → is the level cleared
        var levelCleared = levels.ToDictionary(l => (l.LaneNumber, l.LevelNumber), l => l.Completed);

        return levels
            .Where(l => LaneUnlocked(laneCleared, l.LaneNumber)
                        && levelCleared.GetValueOrDefault((l.LaneNumber, l.LevelNumber - 1), true))
            .Select(l => l.LevelId)
            .ToHashSet();
    }

    public static bool LaneUnlocked(IReadOnlyDictionary<int, bool> laneCleared, int laneNumber) =>
        laneCleared.GetValueOrDefault(laneNumber - 1, true);

    // The player's progress on every level of the given lanes, or of all lanes if laneNumbers is null
    public static async Task<List<LevelState>> LoadAsync(
        ByteBaitDbContext db, Guid playerId, IReadOnlyCollection<int>? laneNumbers, CancellationToken cancellationToken)
    {
        var levels = db.Levels.AsNoTracking();
        if (laneNumbers is not null)
        {
            levels = levels.Where(l => laneNumbers.Contains(l.Lane.Number));
        }

        return await levels
            .Select(l => new LevelState(
                l.Id,
                l.LaneId,
                l.Lane.Number,
                l.Number,
                l.RequiredFish,
                db.Catches.Count(c => c.Result == CatchResult.Caught && c.Cast.LevelId == l.Id && c.Cast.PlayerId == playerId)))
            .ToListAsync(cancellationToken);
    }

    // Whether the player may play the level. Null if the level doesn't exist.
    // Only the level's lane and the lane before it matter, so only those are loaded.
    public static async Task<bool?> IsUnlockedAsync(
        ByteBaitDbContext db, Guid playerId, int levelId, CancellationToken cancellationToken)
    {
        var laneNumber = await db.Levels
            .Where(l => l.Id == levelId)
            .Select(l => (int?)l.Lane.Number)
            .SingleOrDefaultAsync(cancellationToken);

        if (laneNumber is not { } number)
        {
            return null;
        }

        var levels = await LoadAsync(db, playerId, [number - 1, number], cancellationToken);
        return UnlockedLevelIds(levels).Contains(levelId);
    }
}
