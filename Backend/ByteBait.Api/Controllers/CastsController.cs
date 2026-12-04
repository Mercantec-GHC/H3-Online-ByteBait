using ByteBait.Api.Dtos;
using ByteBait.Api.Game;
using ByteBait.Api.Players;
using ByteBait.Api.Weather;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/casts")]
public class CastsController(
    ByteBaitDbContext db,
    CurrentPlayer player,
    FishPicker fishPicker,
    WeatherService weatherService) : ControllerBase
{
    // Saves a cast from the game. [ApiController] returns a 400 ProblemDetails if the body is invalid.
    // A cast on a level also gets its fish here, before the fight starts, so the game can't choose it (S2.8).
    [HttpPost]
    public async Task<ActionResult<CastDto>> Save(SaveCastDto dto, CancellationToken cancellationToken)
    {
        // The weather is fetched before the transaction: if Open-Meteo is slow, the rows aren't locked meanwhile
        var weatherEffects = dto.LevelId is { } levelId ? await WeatherEffectsForLevelAsync(levelId, cancellationToken) : null;

        // One transaction from picking the fish to saving the cast, so an admin can't move the species
        // to another lane in between (see FishSpeciesLocks). The retry strategy for Neon needs it wrapped like this.
        return await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();   // a retry starts over
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

            var result = await SaveCastAsync(dto, weatherEffects, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return result;
        });
    }

    private async Task<ActionResult<CastDto>> SaveCastAsync(
        SaveCastDto dto, WeatherEffects? weatherEffects, CancellationToken cancellationToken)
    {
        var cast = new Cast
        {
            Zone = Enum.Parse<CastZone>(dto.Zone!, ignoreCase: true),
            Strength = dto.Strength!.Value,
            // Npgsql only accepts UTC in a "timestamp with time zone" column
            CastAt = dto.CastAt!.Value.UtcDateTime,
            PlayerId = player.Id,
        };

        Gear? gear = null;
        if (dto.LevelId is { } levelId)
        {
            var level = await db.Levels.AsNoTracking().SingleOrDefaultAsync(l => l.Id == levelId, cancellationToken);
            if (level is null)
            {
                ModelState.AddModelError("levelId", $"There is no level with id {levelId}.");
                return ValidationProblem(ModelState);
            }

            // A level the player hasn't unlocked yet can't be fished on (S3.2). A cast without a level always can.
            if (await Progression.IsUnlockedAsync(db, player.Id, level.Id, cancellationToken) != true)
            {
                return Problem(
                    statusCode: StatusCodes.Status409Conflict,
                    title: Progression.LockedTitle,
                    detail: Progression.LockedDetail(level.Id));
            }

            cast.LevelId = level.Id;
            weatherEffects ??= WeatherEffects.None;
            gear = await PlayerGear.LoadAsync(db, player.Id, cancellationToken);

            if (await PickFishAsync(level.LaneId, cast, weatherEffects, gear, cancellationToken) is { } fish)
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
        return Created((string?)null, CastDto.From(cast, weatherEffects, gear));
    }

    // The weather in the level's town (S3.4). Clear weather if the level or the weather doesn't exist:
    // a lane outside 1-4 has no town, and Open-Meteo may never have answered. A missing level gives 400 later.
    private async Task<WeatherEffects> WeatherEffectsForLevelAsync(int levelId, CancellationToken cancellationToken)
    {
        var laneId = await db.Levels
            .Where(l => l.Id == levelId)
            .Select(l => (int?)l.LaneId)
            .SingleOrDefaultAsync(cancellationToken);

        if (laneId is null || WeatherLanes.Find(laneId.Value) is not { } lane)
        {
            return WeatherEffects.None;
        }

        var weather = await weatherService.GetAsync(lane, cancellationToken);
        return weather is null ? WeatherEffects.None : WeatherEffects.From(weather.Weather);
    }

    // The chances and multipliers are read on every cast, so a change in the admin panel counts straight away
    private async Task<PickedFish?> PickFishAsync(
        int laneId, Cast cast, WeatherEffects weatherEffects, Gear gear, CancellationToken cancellationToken)
    {
        // Locked until the cast is saved, so the species can't be moved away in the meantime
        var species = await db.LaneSpeciesForCastAsync(laneId, cancellationToken);
        var baseChances = await db.RarityChances.ToDictionaryAsync(r => r.Rarity, r => r.BaseChance, cancellationToken);
        var multiplier = await db.ZoneMultipliers
            .Where(z => z.Zone == cast.Zone)
            .Select(z => (double?)z.Multiplier)
            .SingleOrDefaultAsync(cancellationToken) ?? 1.0;

        return fishPicker.Pick(species, cast.Strength, baseChances, multiplier, weatherEffects.Storm, gear);
    }
}
