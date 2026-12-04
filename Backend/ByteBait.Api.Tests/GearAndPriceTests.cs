using ByteBait.Api.Dtos;
using ByteBait.Api.Game;
using ByteBait.Api.Weather;
using ByteBait.Data.Entities;

namespace ByteBait.Api.Tests;

// What equipment does (Gear) and what the hub pays for a fish (FishPrice), S3.5. Pure logic, no database.
public class GearAndPriceTests
{
    private static Equipment Item(EquipmentType type, int power) =>
        new() { Type = type, Name = $"{type} {power}", Price = 100, Power = power };

    [Fact]
    public void No_equipment_is_power_0_everywhere()
    {
        Assert.Equal(Gear.None, Gear.From([]));
        Assert.Equal(1.0, Gear.None.RarityScale);
        Assert.Equal(1.0, Gear.None.PullScale);
    }

    [Fact]
    public void The_best_item_of_each_type_counts()
    {
        var gear = Gear.From(
        [
            Item(EquipmentType.Rod, 1),
            Item(EquipmentType.Rod, 3),
            Item(EquipmentType.Bait, 2),
            Item(EquipmentType.Line, 1),
        ]);

        Assert.Equal(new Gear(RodPower: 3, BaitPower: 2, LinePower: 1), gear);
    }

    [Theory]
    [InlineData(0, 1.0, 1.0)]
    [InlineData(1, 1.25, 0.8)]
    [InlineData(3, 1.75, 0.4)]
    [InlineData(10, 3.5, 0.2)] // the line never takes away more than 80 % of the pull
    public void Bait_and_line_scale_per_power(int power, double rarityScale, double pullScale)
    {
        var gear = new Gear(RodPower: 0, BaitPower: power, LinePower: power);

        Assert.Equal(rarityScale, gear.RarityScale, 10);
        Assert.Equal(pullScale, gear.PullScale, 10);
    }

    [Fact]
    public void Fight_strength_combines_the_storm_and_the_line()
    {
        var storm = WeatherEffects.None with { Storm = true, FightStrength = 1.5 };

        Assert.Equal(1.5, CastGearDto.From(Gear.None, storm).FightStrength);
        Assert.Equal(1.2, CastGearDto.From(new Gear(0, 0, 1), storm).FightStrength);
        Assert.Equal(0.8, CastGearDto.From(new Gear(0, 0, 1), WeatherEffects.None).FightStrength);
    }

    // Perch on lane 1: 0.1-1.2 kg, price 10
    private static readonly FishSpecies Perch = new()
    {
        Name = "Perch",
        MinWeightKg = 0.1,
        MaxWeightKg = 1.2,
        MinLengthCm = 15,
        MaxLengthCm = 40,
        Price = 10,
    };

    [Theory]
    [InlineData(0.1, 5)] // the smallest: 50 %
    [InlineData(0.65, 10)] // the middle: 100 %
    [InlineData(1.2, 15)] // the biggest: 150 %
    [InlineData(0.0, 5)] // below the limits (the admin narrowed them): still 50 %
    [InlineData(2.0, 15)] // above the limits: still 150 %
    public void Price_follows_the_size_within_the_species(double weightKg, int expected)
    {
        Assert.Equal(expected, FishPrice.For(Perch, weightKg));
    }

    [Fact]
    public void Price_is_rounded_to_whole_money()
    {
        // 0.375 of the way: 10 × 0.875 = 8.75 → 9
        Assert.Equal(9, FishPrice.For(Perch, 0.1 + 1.1 * 0.375));
    }

    [Fact]
    public void Species_with_one_fixed_size_sells_for_its_price()
    {
        var fixedSize = new FishSpecies { Name = "Fixed", MinWeightKg = 2, MaxWeightKg = 2, Price = 40 };

        Assert.Equal(40, FishPrice.For(fixedSize, 2));
    }
}
