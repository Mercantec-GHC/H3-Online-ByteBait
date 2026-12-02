using ByteBait.Api.Aquarium;
using ByteBait.Api.Dtos;
using ByteBait.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Controllers;

// A shared aquarium (S3.6): anyone with the link can see it, without logging in.
// Only the player's name and the fish in the aquarium, nothing else about the player.
[ApiController]
[Route("api/aquarium/shared")]
public class SharedAquariumController(ByteBaitDbContext db) : ControllerBase
{
    [HttpGet("{shareCode}")]
    public async Task<ActionResult<SharedAquariumDto>> Get(string shareCode, CancellationToken cancellationToken)
    {
        var owner = await db.Players
            .Where(p => p.AquariumShareCode == shareCode)
            .Select(p => new { p.Id, p.UserName })
            .SingleOrDefaultAsync(cancellationToken);

        // The same answer for a code that never existed and one that was stopped, so codes can't be probed
        if (owner is null)
        {
            return Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "Aquarium not found",
                detail: "The link is wrong, or the aquarium is no longer shared.");
        }

        var fish = await db.CaughtBy(owner.Id).Where(c => c.InAquarium).ToFishAsync(cancellationToken);
        return new SharedAquariumDto(owner.UserName!, fish);
    }
}
