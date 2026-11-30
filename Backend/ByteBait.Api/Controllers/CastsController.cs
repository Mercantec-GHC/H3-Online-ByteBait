using ByteBait.Api.Dtos;
using ByteBait.Api.Game;
using ByteBait.Api.Players;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/casts")]
public class CastsController(ByteBaitDbContext db, CurrentPlayer player, FishPicker fishPicker) : ControllerBase
{
    // Saves a cast from the game. [ApiController] returns a 400 ProblemDetails if the body is invalid.
    // A cast on a level also gets its fish here, before the fight starts, so the game can't choose it (S2.8).
    [HttpPost]
    public Task<ActionResult<CastDto>> Save(SaveCastDto dto, CancellationToken cancellationToken)
    {
        // One transaction from picking the fish to saving the cast, so an admin can't move the species
        // to another lane in between (see FishSpeciesLocks). The retry strategy for Neon needs it wrapped like this.
        return db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();   // a retry starts over
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

            var result = await SaveCastAsync(dto, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return result;
        });
    }

    private async Task<ActionResult<CastDto>> SaveCastAsync(SaveCastDto dto, CancellationToken cancellationToken)
    {
        var cast = new Cast
        {
            Zone = Enum.Parse<CastZone>(dto.Zone!, ignoreCase: true),
            Strength = dto.Strength!.Value,
            // Npgsql only accepts UTC in a "timestamp with time zone" column
            CastAt = dto.CastAt!.Value.UtcDateTime,
            PlayerId = player.Id,
        };

        if (dto.LevelId is { } levelId)
        {
            var level = await db.Levels.AsNoTracking().SingleOrDefaultAsync(l => l.Id == levelId, cancellationToken);
            if (level is null)
            {
                ModelState.AddModelError("levelId", $"There is no level with id {levelId}.");
                return ValidationProblem(ModelState);
            }

            cast.LevelId = level.Id;

            if (await PickFishAsync(level.LaneId, cast, cancellationToken) is { } fish)
            {
                cast.FishSpecies = fish.Species;
                cast.FishSpeciesId = fish.Species.Id;
                cast.WeightKg = fish.WeightKg;
                cast.LengthCm = fish.LengthCm;
            }
        }

        db.Casts.Add(cast);
        await db.SaveChangesAsync(cancellationToken);

        // There is no GET endpoint for a single cast yet, so no Location header
        return Created((string?)null, CastDto.From(cast));
    }

    // The chances and multipliers are read on every cast, so a change in the admin panel counts straight away
    private async Task<PickedFish?> PickFishAsync(int laneId, Cast cast, CancellationToken cancellationToken)
    {
        // Locked until the cast is saved, so the species can't be moved away in the meantime
        var species = await db.LaneSpeciesForCastAsync(laneId, cancellationToken);
        var baseChances = await db.RarityChances.ToDictionaryAsync(r => r.Rarity, r => r.BaseChance, cancellationToken);
        var multiplier = await db.ZoneMultipliers
            .Where(z => z.Zone == cast.Zone)
            .Select(z => (double?)z.Multiplier)
            .SingleOrDefaultAsync(cancellationToken) ?? 1.0;

        return fishPicker.Pick(species, cast.Strength, baseChances, multiplier);
    }
}
