using System.Security.Cryptography;
using ByteBait.Api.Aquarium;
using ByteBait.Api.Dtos;
using ByteBait.Api.Players;
using ByteBait.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace ByteBait.Api.Controllers;

// The player's aquarium (S3.6): keep the best fish instead of selling them, and share the aquarium with a link.
// Always the logged-in player's own fish. The shared aquarium is in SharedAquariumController.
[ApiController]
[Authorize]
[Route("api/aquarium")]
public class AquariumController(ByteBaitDbContext db, CurrentPlayer player) : ControllerBase
{
    public const string FishNotFoundTitle = "Fish not found";
    public const string CantKeepTitle = "Fish can't be kept";

    // The letters a share code is made of, and how long it is. 62^10 codes, so a link can't be guessed.
    private const string ShareCodeLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    private const int ShareCodeLength = 10;

    [HttpGet]
    public async Task<AquariumDto> Get(CancellationToken cancellationToken) => await LoadAsync(cancellationToken);

    // Moves a caught fish to the aquarium instead of selling it
    [HttpPost]
    public async Task<ActionResult<AquariumDto>> Keep(KeepFishDto dto, CancellationToken cancellationToken)
    {
        var catchId = dto.CatchId!.Value;

        // Another player's fish gets the same 404 as an unknown one, like in the hub
        if (!await db.Catches.AnyAsync(c => c.Id == catchId && c.Cast.PlayerId == player.Id, cancellationToken))
        {
            return FishNotFound(catchId);
        }

        // Checks again in the same statement that the fish is still caught, unsold and not kept, so a sale in the hub
        // at the same moment can't also go through: PostgreSQL makes one wait, and the other finds nothing to update
        var kept = await db.CaughtBy(player.Id)
            .Where(c => c.Id == catchId && !c.InAquarium)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.InAquarium, true), cancellationToken);

        if (kept == 0)
        {
            return Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: CantKeepTitle,
                detail: $"Fish {catchId} can't be kept: it was lost, is sold or is already in the aquarium.");
        }

        return await LoadAsync(cancellationToken);
    }

    // Takes a fish out of the aquarium again, so it can be sold
    [HttpDelete("{catchId:int}")]
    public async Task<ActionResult<AquariumDto>> Remove(int catchId, CancellationToken cancellationToken)
    {
        var removed = await db.CaughtBy(player.Id)
            .Where(c => c.Id == catchId && c.InAquarium)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.InAquarium, false), cancellationToken);

        return removed == 0 ? FishNotFound(catchId) : await LoadAsync(cancellationToken);
    }

    // Gives the aquarium a share code, or returns the one it has, so sharing twice gives the same link
    [HttpPost("share")]
    public async Task<AquariumShareDto> Share(CancellationToken cancellationToken)
    {
        for (var attempt = 1; ; attempt++)
        {
            var code = RandomNumberGenerator.GetString(ShareCodeLetters, ShareCodeLength);
            try
            {
                // Only if there is no code yet. Two clicks at once both end up with the code that was saved first.
                await db.Players
                    .Where(p => p.Id == player.Id && p.AquariumShareCode == null)
                    .ExecuteUpdateAsync(s => s.SetProperty(p => p.AquariumShareCode, code), cancellationToken);
                break;
            }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation && attempt < 3)
            {
                // Another player already has that code (very unlikely): try a new one
            }
        }

        var saved = await db.Players.Where(p => p.Id == player.Id).Select(p => p.AquariumShareCode!).SingleAsync(cancellationToken);
        return new AquariumShareDto(saved);
    }

    // Stops sharing: links with the old code stop working, and sharing again gives a new code
    [HttpDelete("share")]
    public async Task<IActionResult> StopSharing(CancellationToken cancellationToken)
    {
        await db.Players
            .Where(p => p.Id == player.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.AquariumShareCode, (string?)null), cancellationToken);
        return NoContent();
    }

    private async Task<AquariumDto> LoadAsync(CancellationToken cancellationToken)
    {
        var caught = db.CaughtBy(player.Id);
        var shareCode = await db.Players.Where(p => p.Id == player.Id).Select(p => p.AquariumShareCode).SingleAsync(cancellationToken);

        return new AquariumDto(
            await caught.Where(c => c.InAquarium).ToFishAsync(cancellationToken),
            await caught.Where(c => !c.InAquarium).ToFishAsync(cancellationToken),
            shareCode);
    }

    private ObjectResult FishNotFound(int catchId) => Problem(
        statusCode: StatusCodes.Status404NotFound,
        title: FishNotFoundTitle,
        detail: $"There is no fish with id {catchId} in your catches.");
}
