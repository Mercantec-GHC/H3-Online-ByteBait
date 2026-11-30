using ByteBait.Api.Dtos;
using ByteBait.Api.Players;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Controllers;

// The logged-in player's Oplà calibration (S3.17). The game reads it when the Oplà is connected
// and shows the calibration screen when there is none yet.
[ApiController]
[Authorize]
[Route("api/account/calibration")]
public class CalibrationController(ByteBaitDbContext db, CurrentPlayer player, TimeProvider time) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<CalibrationDto>> Get(CancellationToken cancellationToken)
    {
        var calibration = await db.PlayerCalibrations.AsNoTracking()
            .SingleOrDefaultAsync(c => c.PlayerId == player.Id, cancellationToken);

        return calibration is null
            ? Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "Not calibrated",
                detail: "The player hasn't calibrated the Oplà yet. Show the calibration screen.")
            : CalibrationDto.From(calibration);
    }

    // Saves the calibration. Calibrating again replaces the old one.
    [HttpPut]
    public async Task<ActionResult<CalibrationDto>> Save(SaveCalibrationDto dto, CancellationToken cancellationToken)
    {
        var calibration = await db.PlayerCalibrations.SingleOrDefaultAsync(c => c.PlayerId == player.Id, cancellationToken);
        if (calibration is null)
        {
            calibration = new PlayerCalibration { PlayerId = player.Id };
            db.PlayerCalibrations.Add(calibration);
        }

        dto.CopyTo(calibration);
        calibration.CalibratedAt = time.GetUtcNow().UtcDateTime;

        await db.SaveChangesAsync(cancellationToken);

        return CalibrationDto.From(calibration);
    }
}
