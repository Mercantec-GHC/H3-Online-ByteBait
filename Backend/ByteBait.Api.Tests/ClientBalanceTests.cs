using System.ComponentModel.DataAnnotations;
using ByteBait.Client.Admin;
using ByteBait.Client.Api;

namespace ByteBait.Api.Tests;

// The Balance page's catch chances form (S3.7): percent in the form, fractions in the API, and the same 100 % rule
public class ClientBalanceTests
{
    private static readonly CatchChances Seeded = new(
        [new RarityChance("rare", 0.20, 11), new RarityChance("legendary", 0.05, 12)],
        [new ZoneMultiplier("red", 0, 21), new ZoneMultiplier("yellow", 1, 22), new ZoneMultiplier("green", 1.5, 23)]);

    [Fact]
    public void The_form_shows_percent_and_sends_fractions_with_the_versions_it_was_opened_with()
    {
        var form = CatchChancesForm.From(Seeded);

        Assert.Equal(20, form.RarePercent);
        Assert.Equal(5, form.LegendaryPercent);

        form.RarePercent = 25;
        var request = form.ToRequest();

        Assert.Equal(new RarityChance("rare", 0.25, 11), request.Rarities[0]);
        Assert.Equal(new RarityChance("legendary", 0.05, 12), request.Rarities[1]);
        Assert.Equal([21u, 22u, 23u], request.Zones.Select(z => z.Version));
    }

    [Fact]
    public void The_outcomes_are_the_chances_times_each_zone_and_common_gets_the_rest()
    {
        var green = CatchChancesForm.From(Seeded).Outcomes.Single(o => o.Zone == "green");

        Assert.Equal(30, green.Rare, precision: 6);
        Assert.Equal(7.5, green.Legendary, precision: 6);
        Assert.Equal(62.5, green.Common, precision: 6);
    }

    [Fact]
    public void More_than_100_percent_in_the_best_zone_is_turned_down_before_it_is_sent()
    {
        var form = CatchChancesForm.From(Seeded);
        form.RarePercent = 50;
        form.Green = 2;

        var errors = new List<ValidationResult>();
        var valid = Validator.TryValidateObject(form, new ValidationContext(form), errors, validateAllProperties: true);

        Assert.False(valid);
        Assert.Contains("110 %", Assert.Single(errors).ErrorMessage);
    }

    // 25 % x 1.5 = 37.5 % is fine without bait, but x 3 for a strong bait would be 112.5 %
    [Fact]
    public void The_rule_and_the_preview_count_the_best_bait()
    {
        var form = CatchChancesForm.From(Seeded with { BestBaitScale = 3 });

        var green = form.OutcomesWithBestBait.Single(o => o.Zone == "green");
        Assert.Equal(90, green.Rare, precision: 6);
        Assert.Equal(22.5, green.Legendary, precision: 6);
        Assert.Equal(0, green.Common, precision: 6);

        var errors = new List<ValidationResult>();
        Assert.False(Validator.TryValidateObject(form, new ValidationContext(form), errors, validateAllProperties: true));
        Assert.Contains("112.5 % in the best zone with the best bait (×3)", Assert.Single(errors).ErrorMessage);
    }

    [Theory]
    [InlineData("Species has changed", true)]
    [InlineData("Catch chances have changed", true)]
    [InlineData("Equipment has changed", true)]
    [InlineData("Level has changed", true)]
    [InlineData("Species already exists on the lane", false)]
    [InlineData(null, false)]
    public void A_save_turned_down_because_another_admin_saved_first_is_recognised(string? title, bool expected) =>
        Assert.Equal(expected, AdminClient.ChangedByAnotherAdmin(new ApiError("message", new Dictionary<string, string[]>(), title)));
}
