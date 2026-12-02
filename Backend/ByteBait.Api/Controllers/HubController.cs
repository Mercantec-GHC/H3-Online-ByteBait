using ByteBait.Api.Dtos;
using ByteBait.Api.Game;
using ByteBait.Api.Players;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace ByteBait.Api.Controllers;

// The hub (S3.5): sell caught fish for money and buy a better rod, bait and line.
// Always the logged-in player's own money, fish and equipment.
[ApiController]
[Authorize]
[Route("api/hub")]
public class HubController(ByteBaitDbContext db, CurrentPlayer player, TimeProvider time) : ControllerBase
{
    public const string FishNotFoundTitle = "Fish not found";
    public const string FishNotForSaleTitle = "Fish can't be sold";
    public const string AlreadyOwnedTitle = "Already owned";
    public const string NotEnoughMoneyTitle = "Not enough money";

    [HttpGet]
    public async Task<ActionResult<HubDto>> Get(CancellationToken cancellationToken) =>
        await LoadHubAsync(cancellationToken);

    // Sells the fish all at once, or none of them if one can't be sold
    [HttpPost("sell")]
    public async Task<ActionResult<HubDto>> Sell(SellFishDto dto, CancellationToken cancellationToken)
    {
        var catchIds = dto.CatchIds!.Distinct().ToList();

        // Only the player's own catches. Another player's fish gets the same 404 as an unknown one.
        var catches = await db.Catches
            .AsNoTracking()
            .Where(c => catchIds.Contains(c.Id) && c.Cast.PlayerId == player.Id)
            .Select(c => new { c.Id, c.Result, c.SoldAt, c.InAquarium, c.Cast.FishSpecies, c.Cast.WeightKg })
            .ToListAsync(cancellationToken);

        var missing = catchIds.Except(catches.Select(c => c.Id)).ToList();
        if (missing.Count > 0)
        {
            return Problem(statusCode: StatusCodes.Status404NotFound, title: FishNotFoundTitle,
                detail: $"There is no caught fish with id {string.Join(", ", missing)}.");
        }

        var notForSale = catches
            .Where(c => c.Result != CatchResult.Caught || c.SoldAt is not null || c.InAquarium || c.FishSpecies is null)
            .Select(c => c.Id)
            .ToList();
        if (notForSale.Count > 0)
        {
            return FishNotForSale(notForSale);
        }

        var prices = catches.ToDictionary(c => c.Id, c => FishPrice.For(c.FishSpecies!, c.WeightKg!.Value));
        var soldAt = time.GetUtcNow().UtcDateTime;

        var sold = await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

            // Each update checks again that the fish is still for sale. If the same fish is being sold or moved
            // to the aquarium at the same moment, PostgreSQL makes this wait and then finds nothing to update.
            foreach (var (catchId, price) in prices)
            {
                var updated = await db.Catches
                    .Where(c => c.Id == catchId && c.SoldAt == null && !c.InAquarium)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(c => c.SoldAt, soldAt)
                        .SetProperty(c => c.SoldFor, price), cancellationToken);

                if (updated == 0)
                {
                    return false;   // the transaction is rolled back when it is disposed
                }
            }

            var total = prices.Values.Sum();
            await db.Players
                .Where(p => p.Id == player.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.Money, p => p.Money + total), cancellationToken);

            await transaction.CommitAsync(cancellationToken);
            return true;
        });

        if (!sold)
        {
            return Problem(statusCode: StatusCodes.Status409Conflict, title: FishNotForSaleTitle,
                detail: "One of the fish was sold or moved to the aquarium at the same time. Nothing was sold.");
        }

        return await LoadHubAsync(cancellationToken);
    }

    [HttpPost("buy")]
    public async Task<ActionResult<HubDto>> Buy(BuyEquipmentDto dto, CancellationToken cancellationToken)
    {
        var equipmentId = dto.EquipmentId!.Value;
        var equipment = await db.Equipment.AsNoTracking().SingleOrDefaultAsync(e => e.Id == equipmentId, cancellationToken);
        if (equipment is null)
        {
            return Problem(statusCode: StatusCodes.Status404NotFound, title: "Equipment not found",
                detail: $"There is no equipment with id {equipmentId}.");
        }

        if (await db.PlayerEquipment.AnyAsync(pe => pe.PlayerId == player.Id && pe.EquipmentId == equipmentId, cancellationToken))
        {
            return AlreadyOwned(equipment);
        }

        var outcome = await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();   // a retry starts over
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

            // Takes the money only if there is enough, in one statement, so two purchases at once can't both pay
            // with the same money. The check on players.money (>= 0) is a second guard.
            var paid = await db.Players
                .Where(p => p.Id == player.Id && p.Money >= equipment.Price)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.Money, p => p.Money - equipment.Price), cancellationToken);

            if (paid == 0)
            {
                return BuyOutcome.NotEnoughMoney;
            }

            db.PlayerEquipment.Add(new PlayerEquipment { PlayerId = player.Id, EquipmentId = equipmentId });
            try
            {
                await db.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
            {
                // The same item bought twice at once: the primary key stopped the second, and the payment is rolled back
                return BuyOutcome.AlreadyOwned;
            }

            await transaction.CommitAsync(cancellationToken);
            return BuyOutcome.Bought;
        });

        return outcome switch
        {
            BuyOutcome.NotEnoughMoney => Problem(statusCode: StatusCodes.Status409Conflict, title: NotEnoughMoneyTitle,
                detail: $"{equipment.Name} costs {equipment.Price}, and you don't have enough money."),
            BuyOutcome.AlreadyOwned => AlreadyOwned(equipment),
            _ => await LoadHubAsync(cancellationToken),
        };
    }

    private enum BuyOutcome
    {
        Bought,
        NotEnoughMoney,
        AlreadyOwned,
    }

    private ObjectResult FishNotForSale(IEnumerable<int> catchIds) => Problem(
        statusCode: StatusCodes.Status409Conflict,
        title: FishNotForSaleTitle,
        detail: $"Fish {string.Join(", ", catchIds)} can't be sold: it was lost, is already sold or is in the aquarium.");

    private ObjectResult AlreadyOwned(Equipment equipment) => Problem(
        statusCode: StatusCodes.Status409Conflict,
        title: AlreadyOwnedTitle,
        detail: $"You already own {equipment.Name}.");

    private async Task<HubDto> LoadHubAsync(CancellationToken cancellationToken)
    {
        db.ChangeTracker.Clear();

        var money = await db.Players
            .Where(p => p.Id == player.Id)
            .Select(p => p.Money)
            .SingleAsync(cancellationToken);

        var fish = await db.Catches
            .AsNoTracking()
            .Where(c => c.Cast.PlayerId == player.Id
                        && c.Result == CatchResult.Caught
                        && c.SoldAt == null
                        && !c.InAquarium
                        && c.Cast.FishSpecies != null)
            .OrderByDescending(c => c.ResolvedAt)
            .ThenByDescending(c => c.Id)
            .Select(c => new
            {
                c.Id,
                c.ResolvedAt,
                Species = c.Cast.FishSpecies!,
                WeightKg = c.Cast.WeightKg!.Value,
                LengthCm = c.Cast.LengthCm!.Value,
                LaneNumber = c.Cast.Level!.Lane.Number,
            })
            .ToListAsync(cancellationToken);

        var owned = await db.PlayerEquipment
            .Where(pe => pe.PlayerId == player.Id)
            .Select(pe => pe.EquipmentId)
            .ToListAsync(cancellationToken);

        // Sorted here and not in SQL: the type is stored as text, and the shop shows rod, bait, line
        var shop = (await db.Equipment.AsNoTracking().ToListAsync(cancellationToken))
            .OrderBy(e => e.Type)
            .ThenBy(e => e.Power)
            .ThenBy(e => e.Price)
            .ThenBy(e => e.Id)
            .ToList();

        var gear = Gear.From(shop.Where(e => owned.Contains(e.Id)));

        // In use: the best owned item of its type. If two have the same power, the first in the list.
        var inUse = shop
            .Where(e => owned.Contains(e.Id))
            .GroupBy(e => e.Type)
            .Select(g => g.OrderByDescending(e => e.Power).First().Id)
            .ToHashSet();

        return new HubDto(
            money,
            fish.Select(f => new HubFishDto(
                f.Id,
                f.Species.Id,
                f.Species.Name,
                f.Species.Rarity.ToString().ToLowerInvariant(),
                f.WeightKg,
                f.LengthCm,
                f.LaneNumber,
                f.ResolvedAt,
                FishPrice.For(f.Species, f.WeightKg))).ToList(),
            shop.Select(e => new HubEquipmentDto(
                e.Id,
                e.Type.ToApi(),
                e.Name,
                e.Price,
                e.Power,
                owned.Contains(e.Id),
                inUse.Contains(e.Id))).ToList(),
            GearDto.From(gear));
    }
}
