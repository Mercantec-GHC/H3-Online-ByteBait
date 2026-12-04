using System.Net;
using ByteBait.Client.Admin;
using static ByteBait.Api.Tests.FakeApi;

namespace ByteBait.Api.Tests;

// The Statistics page's numbers (S3.8): reading the API's JSON, lane totals, catch rate and shares per zone
public class ClientStatsTests
{
    private static SpeciesCatchStats Species(int lane, string name, int hooked, int caught, int lost) =>
        new(Id: 0, lane, $"Lane {lane}", name, "common", "shallow", hooked, caught, lost);

    [Fact]
    public async Task The_json_from_the_api_is_read()
    {
        var admin = new AdminClient(new FakeApi(Answer(HttpStatusCode.OK, """
            {"species":[{"id":3,"laneNumber":1,"laneName":"Nordborg Sø","name":"Pike","rarity":"legendary","depth":"shallow",
                         "hooked":9,"caught":4,"lost":3}],
             "zones":[{"zone":"red","common":5,"rare":0,"legendary":0},{"zone":"yellow","common":8,"rare":2,"legendary":1},
                      {"zone":"green","common":0,"rare":0,"legendary":0}]}
            """)).Client);

        var stats = await admin.GetCatchStatsAsync();

        Assert.Equal(new SpeciesCatchStats(3, 1, "Nordborg Sø", "Pike", "legendary", "shallow", 9, 4, 3), Assert.Single(stats!.Species));
        Assert.Equal(["red", "yellow", "green"], stats.Zones.Select(z => z.Zone));
        Assert.Equal(11, stats.Zones[1].Hooked);
    }

    [Fact]
    public void Lanes_add_up_their_species_in_lane_order()
    {
        var stats = new CatchStats(
            [Species(1, "Perch", 10, 6, 2), Species(1, "Pike", 2, 1, 1), Species(2, "Trout", 4, 0, 4)],
            []);

        Assert.Equal(
            [new LaneCatchStats(1, "Lane 1", 12, 7, 3), new LaneCatchStats(2, "Lane 2", 4, 0, 4)],
            stats.Lanes);
    }

    // 6 caught and 2 lost is 75 %: the two fights that never ended don't count
    [Fact]
    public void Catch_rate_is_caught_out_of_the_fights_that_ended()
    {
        Assert.Equal(75, Species(1, "Perch", 10, 6, 2).CatchRate);
        Assert.Equal(0, Species(1, "Perch", 4, 0, 4).CatchRate);
    }

    [Fact]
    public void Catch_rate_is_empty_before_any_fight_has_ended()
    {
        Assert.Null(Species(1, "Perch", 3, 0, 0).CatchRate);
    }

    [Fact]
    public void A_zone_shows_each_rarity_as_a_share_of_the_fish_hooked_there()
    {
        var (common, rare, legendary) = new ZoneCatchStats("green", 15, 4, 1).Percentages!.Value;

        Assert.Equal(75, common, precision: 6);
        Assert.Equal(20, rare, precision: 6);
        Assert.Equal(5, legendary, precision: 6);
    }

    [Fact]
    public void A_zone_without_casts_has_no_shares()
    {
        Assert.Null(new ZoneCatchStats("red", 0, 0, 0).Percentages);
    }
}
