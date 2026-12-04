using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Api.Dtos;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ByteBait.Api.Tests;

// GET /api/admin/stats/catches (S3.8). Other tests cast at the same time, so the counts per species are checked
// on the test's own lane, which nothing else fishes on. The zones count every cast, so they are only checked
// for their shape here and for the counting in ZoneCatchStatsDto_* below.
public sealed class AdminStatsEndpointTests : IClassFixture<ApiFactory>, IAsyncLifetime
{
    private const string Url = "/api/admin/stats/catches";

    private readonly ApiFactory _factory;
    private TestPlayer _admin = null!;
    private TestLevel _level = null!;

    public AdminStatsEndpointTests(ApiFactory factory)
    {
        _factory = factory;

        if (ApiFactory.HasDatabase)
        {
            using var scope = factory.Services.CreateScope();
            scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>().Database.Migrate();
        }
    }

    public async Task InitializeAsync()
    {
        if (ApiFactory.HasDatabase)
        {
            _admin = await TestPlayer.RegisterAdminAsync(_factory);
            _level = await TestLevel.CreateAsync(_factory);
        }
    }

    public async Task DisposeAsync()
    {
        if (_admin is not null)
        {
            await _level.DisposeAsync();
            await _admin.DisposeAsync();
        }
    }

    // ---------- Who may use it ----------

    [Fact]
    public async Task Stats_require_login()
    {
        var client = await TestPlayer.CreateClientWithTokenAsync(_factory);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Url)).StatusCode);
    }

    [PostgresFact]
    public async Task Stats_return_403_without_the_admin_role()
    {
        await using var player = await TestPlayer.RegisterAsync(_factory);

        Assert.Equal(HttpStatusCode.Forbidden, (await player.Client.GetAsync(Url)).StatusCode);
    }

    // ---------- Species ----------

    [PostgresFact]
    public async Task A_species_nobody_has_hooked_is_listed_with_zeros()
    {
        var row = await OwnSpeciesAsync();

        Assert.Equal(_level.LaneNumber, row.GetProperty("laneNumber").GetInt32());
        Assert.Equal(_level.Species!.Name, row.GetProperty("name").GetString());
        Assert.Equal("common", row.GetProperty("rarity").GetString());
        Assert.Equal("deep", row.GetProperty("depth").GetString());
        Assert.Equal(0, row.GetProperty("hooked").GetInt32());
        Assert.Equal(0, row.GetProperty("caught").GetInt32());
        Assert.Equal(0, row.GetProperty("lost").GetInt32());
    }

    [PostgresFact]
    public async Task Hooked_caught_and_lost_are_counted_per_species()
    {
        // Four on the hook: two caught, one lost and one fight that was never finished
        await AddCastsAsync(CatchResult.Caught, CatchResult.Caught, CatchResult.Lost, null);

        var row = await OwnSpeciesAsync();

        Assert.Equal(4, row.GetProperty("hooked").GetInt32());
        Assert.Equal(2, row.GetProperty("caught").GetInt32());
        Assert.Equal(1, row.GetProperty("lost").GetInt32());
    }

    [PostgresFact]
    public async Task Sold_fish_and_fish_in_the_aquarium_still_count_as_caught()
    {
        await AddCastsAsync(CatchResult.Caught, CatchResult.Caught);
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>();
            var catches = await db.Catches.Where(c => c.Cast.LevelId == _level.LevelId).OrderBy(c => c.Id).ToListAsync();
            catches[0].SoldAt = DateTime.UtcNow;
            catches[0].SoldFor = 10;
            catches[1].InAquarium = true;
            await db.SaveChangesAsync();
        }

        var row = await OwnSpeciesAsync();

        Assert.Equal(2, row.GetProperty("caught").GetInt32());
    }

    [PostgresFact]
    public async Task Seeded_species_are_sorted_by_lane_depth_and_rarity()
    {
        var stats = await _admin.Client.GetFromJsonAsync<JsonElement>(Url);
        var lane1 = stats.GetProperty("species").EnumerateArray()
            .Where(s => s.GetProperty("laneNumber").GetInt32() == 1)
            .Select(s => $"{s.GetProperty("depth").GetString()} {s.GetProperty("rarity").GetString()}")
            .ToList();

        // The seeded lane 1 may have more species if an admin has added some, so only the order is checked
        string[] order = ["shallow common", "shallow rare", "shallow legendary", "deep common", "deep rare", "deep legendary"];
        Assert.Equal(order, order.Where(lane1.Contains));
        Assert.Equal(lane1.OrderBy(s => Array.IndexOf(order, s)), lane1);
    }

    // ---------- Zones ----------

    [PostgresFact]
    public async Task Zones_are_listed_red_yellow_green_with_the_own_casts_included()
    {
        await AddCastsAsync(CatchResult.Caught);   // a yellow cast with a common fish

        var zones = (await _admin.Client.GetFromJsonAsync<JsonElement>(Url)).GetProperty("zones").EnumerateArray().ToList();

        Assert.Equal(["red", "yellow", "green"], zones.Select(z => z.GetProperty("zone").GetString()));
        Assert.True(zones[1].GetProperty("common").GetInt32() >= 1);
    }

    [Fact]
    public void ZoneCatchStatsDto_has_a_row_for_every_zone_even_without_casts()
    {
        var zones = ZoneCatchStatsDto.From([(CastZone.Green, Rarity.Rare, 3)]);

        Assert.Equal(
            [
                new ZoneCatchStatsDto("red", 0, 0, 0),
                new ZoneCatchStatsDto("yellow", 0, 0, 0),
                new ZoneCatchStatsDto("green", 0, 3, 0),
            ],
            zones);
    }

    [Fact]
    public void ZoneCatchStatsDto_puts_each_rarity_in_its_own_column()
    {
        var zones = ZoneCatchStatsDto.From(
        [
            (CastZone.Yellow, Rarity.Common, 7),
            (CastZone.Yellow, Rarity.Rare, 2),
            (CastZone.Yellow, Rarity.Legendary, 1),
            (CastZone.Red, Rarity.Common, 4),
        ]);

        Assert.Equal(new ZoneCatchStatsDto("red", 4, 0, 0), zones[0]);
        Assert.Equal(new ZoneCatchStatsDto("yellow", 7, 2, 1), zones[1]);
    }

    // ---------- Helpers ----------

    private async Task<JsonElement> OwnSpeciesAsync()
    {
        var stats = await _admin.Client.GetFromJsonAsync<JsonElement>(Url);
        return stats.GetProperty("species").EnumerateArray().Single(s => s.GetProperty("id").GetInt32() == _level.Species!.Id);
    }

    // Yellow casts on the test's own species, saved straight in the database, so the test doesn't depend on
    // the catch chances. Null means the fight was never finished.
    private async Task AddCastsAsync(params CatchResult?[] results)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>();

        foreach (var result in results)
        {
            var cast = new Cast
            {
                Zone = CastZone.Yellow,
                Strength = 0.8,
                CastAt = DateTime.UtcNow,
                PlayerId = _admin.Id,
                LevelId = _level.LevelId,
                FishSpeciesId = _level.Species!.Id,
                WeightKg = TestLevel.MinWeightKg,
                LengthCm = TestLevel.MinLengthCm,
            };
            db.Add(cast);
            if (result is { } ended)
            {
                db.Add(new Catch { Cast = cast, Result = ended });
            }
        }

        await db.SaveChangesAsync();
    }
}
