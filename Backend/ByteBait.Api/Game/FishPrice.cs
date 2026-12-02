using ByteBait.Data.Entities;

namespace ByteBait.Api.Game;

// What the hub pays for a caught fish (S3.5, BESLUTNING Bjarke): the species' price times how big the fish is
// within the species' limits, from 50 % for the smallest to 150 % for the biggest. Rounded to whole money.
// The species' current price and limits are used, so a price change in the admin panel counts straight away.
public static class FishPrice
{
    public const double SmallestShare = 0.5;
    public const double BiggestShare = 1.5;

    public static int For(FishSpecies species, double weightKg)
    {
        var range = species.MaxWeightKg - species.MinWeightKg;

        // A species with one fixed size is in the middle. The fraction is kept within 0-1 in case
        // the admin has narrowed the limits since the fish was caught.
        var fraction = range > 0 ? Math.Clamp((weightKg - species.MinWeightKg) / range, 0, 1) : 0.5;

        var share = SmallestShare + (BiggestShare - SmallestShare) * fraction;
        return (int)Math.Round(species.Price * share, MidpointRounding.AwayFromZero);
    }
}
