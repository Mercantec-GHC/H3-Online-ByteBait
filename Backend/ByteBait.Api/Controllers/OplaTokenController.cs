using ByteBait.Api.Opla;
using ByteBait.Api.Players;
using ByteBait.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Controllers;

// Whether the player's Oplà is on WiFi (Connected)
public record OplaTokenStatusDto(bool HasToken, DateTime? CreatedAt, bool Connected);

// The token itself is only in this response. Afterwards only its hash is saved.
public record OplaTokenDto(string Token, DateTime CreatedAt);

// The token the player's Oplà uses on WiFi (S3.9). The player makes it in the game and puts it in arduino_secrets.h.
[ApiController]
[Authorize]
[Route("api/account/opla-token")]
public class OplaTokenController(ByteBaitDbContext db, CurrentPlayer player, OplaRelay relay, TimeProvider time)
    : ControllerBase
{
    [HttpGet]
    public async Task<OplaTokenStatusDto> Get(CancellationToken cancellationToken)
    {
        var createdAt = await db.Players
            .Where(p => p.Id == player.Id)
            .Select(p => p.OplaTokenCreatedAt)
            .SingleAsync(cancellationToken);

        return new OplaTokenStatusDto(createdAt is not null, createdAt, relay.IsOplaConnected(player.Id));
    }

    // Makes a new token. The old one stops working, and an Oplà connected with it is disconnected.
    [HttpPost]
    public async Task<ActionResult<OplaTokenDto>> Create(CancellationToken cancellationToken)
    {
        var token = OplaTokens.Create();
        var createdAt = time.GetUtcNow().UtcDateTime;

        await db.Players
            .Where(p => p.Id == player.Id)
            .ExecuteUpdateAsync(s => s
                .SetProperty(p => p.OplaTokenHash, OplaTokens.Hash(token))
                .SetProperty(p => p.OplaTokenCreatedAt, createdAt), cancellationToken);

        await relay.DisconnectOplaAsync(player.Id);

        // There is no GET for the token itself, only for the status
        return Created((string?)null, new OplaTokenDto(token, createdAt));
    }

    // Removes the token, so the Oplà can't connect over WiFi until a new one is made
    [HttpDelete]
    public async Task<IActionResult> Delete(CancellationToken cancellationToken)
    {
        await db.Players
            .Where(p => p.Id == player.Id)
            .ExecuteUpdateAsync(s => s
                .SetProperty(p => p.OplaTokenHash, (string?)null)
                .SetProperty(p => p.OplaTokenCreatedAt, (DateTime?)null), cancellationToken);

        await relay.DisconnectOplaAsync(player.Id);
        return NoContent();
    }
}
