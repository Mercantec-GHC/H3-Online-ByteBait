using ByteBait.Api.Dtos;
using ByteBait.Api.Game;
using ByteBait.Api.Players;
using ByteBait.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Controllers;

// The lanes and levels with the logged-in player's progress (S3.2), so the game can show what is open.
// The weather per lane is in WeatherController (GET /api/lanes/{laneId}/weather).
[ApiController]
[Authorize]
[Route("api/lanes")]
public class LanesController(ByteBaitDbContext db, CurrentPlayer player) : ControllerBase
{
    [HttpGet]
    public async Task<IReadOnlyList<LaneDto>> Get(CancellationToken cancellationToken)
    {
        var lanes = await db.Lanes
            .AsNoTracking()
            .OrderBy(l => l.Number)
            .Select(l => new { l.Id, l.Number, l.Name, l.City })
            .ToListAsync(cancellationToken);

        var levels = await Progression.LoadAsync(db, player.Id, laneNumbers: null, cancellationToken);
        var unlocked = Progression.UnlockedLevelIds(levels);
        var laneCleared = Progression.ClearedLanes(levels);

        return lanes
            .Select(lane =>
            {
                var laneLevels = levels
                    .Where(l => l.LaneId == lane.Id)
                    .OrderBy(l => l.LevelNumber)
                    .Select(l => new LaneLevelDto(l.LevelId, l.LevelNumber, l.RequiredFish, l.CaughtFish, l.Completed, unlocked.Contains(l.LevelId)))
                    .ToList();

                return new LaneDto(
                    lane.Id,
                    lane.Number,
                    lane.Name,
                    lane.City,
                    Progression.LaneUnlocked(laneCleared, lane.Number),
                    Completed: laneCleared.GetValueOrDefault(lane.Number),
                    laneLevels);
            })
            .ToList();
    }
}
