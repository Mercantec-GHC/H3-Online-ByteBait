using ByteBait.Api.Dtos;
using ByteBait.Api.Game;
using ByteBait.Api.Players;
using ByteBait.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ByteBait.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/levels")]
public class LevelsController(ByteBaitDbContext db, CurrentPlayer player) : ControllerBase
{
    // Starts a level: the game gets the requirement and how many fish the player has caught on it.
    // There is no session (docs/data-model.md): the game sends the levelId with each cast instead.
    [HttpPost("{levelId:int}/start")]
    public async Task<ActionResult<LevelProgressDto>> Start(int levelId, CancellationToken cancellationToken)
    {
        var progress = await LevelProgressDto.LoadAsync(db, levelId, player.Id, cancellationToken);

        if (progress is null)
        {
            return Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "Level not found",
                detail: $"There is no level with id {levelId}.");
        }

        // A level the player hasn't unlocked yet can't be played (S3.2)
        if (await Progression.IsUnlockedAsync(db, player.Id, levelId, cancellationToken) != true)
        {
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: Progression.LockedTitle,
                detail: Progression.LockedDetail(levelId));
        }

        return progress;
    }
}
