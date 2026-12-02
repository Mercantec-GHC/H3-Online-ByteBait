using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Api.Controllers;
using ByteBait.Api.Players;
using ByteBait.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ByteBait.Api.Tests;

// GET /api/hub, POST /api/hub/sell and POST /api/hub/buy (S3.5). Every test runs as its own player, so they need
// the database. Prices and power come from the seeded equipment (ids 1-9).
public sealed class HubEndpointTests : IClassFixture<ApiFactory>, IAsyncLifetime
{
    // Seeded equipment
    private const int CarbonRod = 1;        // rod, power 1, 200
    private const int Nightcrawler = 2;     // bait, power 1, 50
    private const int BraidedLine = 3;      // line, power 1, 150
    private const int BoatRod = 4;          // rod, power 2, 700

    private readonly ApiFactory _factory;
    private TestPlayer _player = null!;
    private HttpClient _client = null!;

    public HubEndpointTests(ApiFactory factory)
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
            _player = await TestPlayer.RegisterAsync(_factory);
            _client = _player.Client;
        }
    }

    public async Task DisposeAsync()
    {
        if (_player is not null)
        {
            await _player.DisposeAsync();
        }
    }

    // ---------- GET /api/hub ----------

    [PostgresFact]
    public async Task New_player_has_no_money_no_fish_and_owns_nothing()
    {
        var hub = await GetHubAsync();

        Assert.Equal(0, hub.GetProperty("money").GetInt32());
        Assert.Empty(hub.GetProperty("fish").EnumerateArray());
        Assert.Equal(0, hub.GetProperty("gear").GetProperty("rodPower").GetInt32());

        var shop = hub.GetProperty("equipment").EnumerateArray().ToList();
        Assert.All(shop, e => Assert.False(e.GetProperty("owned").GetBoolean()));

        // Rod, bait, line, cheapest first
        var seeded = shop.Where(e => e.GetProperty("id").GetInt32() <= 9).Select(e => e.GetProperty("id").GetInt32()).ToList();
        Assert.Equal([1, 4, 7, 2, 5, 8, 3, 6, 9], seeded);
        var rod = shop.Single(e => e.GetProperty("id").GetInt32() == CarbonRod);
        Assert.Equal("rod", rod.GetProperty("type").GetString());
        Assert.Equal("Carbon Rod", rod.GetProperty("name").GetString());
        Assert.Equal(200, rod.GetProperty("price").GetInt32());
        Assert.Equal(1, rod.GetProperty("power").GetInt32());
    }

    [PostgresFact]
    public async Task Caught_fish_is_in_the_hub_with_its_price()
    {
        await using var level = await TestLevel.CreateAsync(_factory);
        var (catchId, weightKg) = await CatchFishAsync(level.LevelId);

        var fish = (await GetHubAsync()).GetProperty("fish").EnumerateArray().Single();

        Assert.Equal(catchId, fish.GetProperty("catchId").GetInt32());
        Assert.Equal(level.Species!.Id, fish.GetProperty("speciesId").GetInt32());
        Assert.Equal(level.Species.Name, fish.GetProperty("name").GetString());
        Assert.Equal("common", fish.GetProperty("rarity").GetString());
        Assert.Equal(weightKg, fish.GetProperty("weightKg").GetDouble());
        Assert.Equal(level.LaneNumber, fish.GetProperty("laneNumber").GetInt32());
        Assert.Equal(ExpectedPrice(weightKg), fish.GetProperty("price").GetInt32());
    }

    [PostgresFact]
    public async Task Lost_fish_is_not_in_the_hub()
    {
        await using var level = await TestLevel.CreateAsync(_factory);
        await CatchFishAsync(level.LevelId, result: "lost");

        Assert.Empty((await GetHubAsync()).GetProperty("fish").EnumerateArray());
    }

    // ---------- POST /api/hub/sell ----------

    [PostgresFact]
    public async Task Selling_fish_gives_money_and_saves_the_price()
    {
        await using var level = await TestLevel.CreateAsync(_factory);
        var (first, firstWeight) = await CatchFishAsync(level.LevelId);
        var (second, secondWeight) = await CatchFishAsync(level.LevelId);
        var expected = ExpectedPrice(firstWeight) + ExpectedPrice(secondWeight);

        var response = await _client.PostAsJsonAsync("/api/hub/sell", new { catchIds = new[] { first, second } });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var hub = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(expected, hub.GetProperty("money").GetInt32());
        Assert.Empty(hub.GetProperty("fish").EnumerateArray());

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>();
        var sold = await db.Catches.Where(c => c.Id == first || c.Id == second).ToListAsync();
        Assert.All(sold, c => Assert.NotNull(c.SoldAt));
        Assert.Equal(expected, sold.Sum(c => c.SoldFor));
    }

    [PostgresFact]
    public async Task Selling_the_same_fish_twice_returns_409_and_pays_once()
    {
        await using var level = await TestLevel.CreateAsync(_factory);
        var (catchId, weightKg) = await CatchFishAsync(level.LevelId);
        await _client.PostAsJsonAsync("/api/hub/sell", new { catchIds = new[] { catchId } });

        var response = await _client.PostAsJsonAsync("/api/hub/sell", new { catchIds = new[] { catchId } });

        await AssertProblemAsync(response, HttpStatusCode.Conflict, HubController.FishNotForSaleTitle);
        Assert.Equal(ExpectedPrice(weightKg), (await GetHubAsync()).GetProperty("money").GetInt32());
    }

    [PostgresFact]
    public async Task Selling_a_lost_fish_returns_409_and_sells_nothing()
    {
        await using var level = await TestLevel.CreateAsync(_factory);
        var (caught, _) = await CatchFishAsync(level.LevelId);
        var (lost, _) = await CatchFishAsync(level.LevelId, result: "lost");

        var response = await _client.PostAsJsonAsync("/api/hub/sell", new { catchIds = new[] { caught, lost } });

        await AssertProblemAsync(response, HttpStatusCode.Conflict, HubController.FishNotForSaleTitle);
        var hub = await GetHubAsync();
        Assert.Equal(0, hub.GetProperty("money").GetInt32());
        Assert.Single(hub.GetProperty("fish").EnumerateArray());
    }

    [PostgresFact]
    public async Task Selling_fish_in_the_aquarium_returns_409()
    {
        await using var level = await TestLevel.CreateAsync(_factory);
        var (catchId, _) = await CatchFishAsync(level.LevelId);
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>();
            await db.Catches.Where(c => c.Id == catchId).ExecuteUpdateAsync(s => s.SetProperty(c => c.InAquarium, true));
        }

        var response = await _client.PostAsJsonAsync("/api/hub/sell", new { catchIds = new[] { catchId } });

        await AssertProblemAsync(response, HttpStatusCode.Conflict, HubController.FishNotForSaleTitle);
    }

    [PostgresFact]
    public async Task Selling_another_players_fish_returns_404()
    {
        await using var level = await TestLevel.CreateAsync(_factory);
        var (catchId, _) = await CatchFishAsync(level.LevelId);
        await using var other = await TestPlayer.RegisterAsync(_factory);

        var response = await other.Client.PostAsJsonAsync("/api/hub/sell", new { catchIds = new[] { catchId } });

        await AssertProblemAsync(response, HttpStatusCode.NotFound, HubController.FishNotFoundTitle);
        Assert.Single((await GetHubAsync()).GetProperty("fish").EnumerateArray());
    }

    [PostgresFact]
    public async Task Selling_nothing_returns_400()
    {
        var response = await _client.PostAsJsonAsync("/api/hub/sell", new { catchIds = Array.Empty<int>() });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(problem.GetProperty("errors").TryGetProperty("catchIds", out _));
    }

    // ---------- POST /api/hub/buy ----------

    [PostgresFact]
    public async Task Buying_without_enough_money_returns_409_and_takes_nothing()
    {
        await GiveMoneyAsync(199);

        var response = await _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = CarbonRod });

        await AssertProblemAsync(response, HttpStatusCode.Conflict, HubController.NotEnoughMoneyTitle);
        var hub = await GetHubAsync();
        Assert.Equal(199, hub.GetProperty("money").GetInt32());
        Assert.False(Equipment(hub, CarbonRod).GetProperty("owned").GetBoolean());
    }

    [PostgresFact]
    public async Task Buying_takes_the_money_and_the_item_is_used()
    {
        await GiveMoneyAsync(1000);

        var response = await _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = CarbonRod });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var hub = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(800, hub.GetProperty("money").GetInt32());
        var rod = Equipment(hub, CarbonRod);
        Assert.True(rod.GetProperty("owned").GetBoolean());
        Assert.True(rod.GetProperty("inUse").GetBoolean());
        Assert.Equal(1, hub.GetProperty("gear").GetProperty("rodPower").GetInt32());
    }

    [PostgresFact]
    public async Task A_better_item_takes_over()
    {
        await GiveMoneyAsync(900);
        await _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = CarbonRod });

        var hub = await (await _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = BoatRod }))
            .Content.ReadFromJsonAsync<JsonElement>();

        Assert.Equal(0, hub.GetProperty("money").GetInt32());
        Assert.False(Equipment(hub, CarbonRod).GetProperty("inUse").GetBoolean());
        Assert.True(Equipment(hub, BoatRod).GetProperty("inUse").GetBoolean());
        Assert.Equal(2, hub.GetProperty("gear").GetProperty("rodPower").GetInt32());
    }

    [PostgresFact]
    public async Task Buying_the_same_item_twice_returns_409_and_pays_once()
    {
        await GiveMoneyAsync(500);
        await _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = CarbonRod });

        var response = await _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = CarbonRod });

        await AssertProblemAsync(response, HttpStatusCode.Conflict, HubController.AlreadyOwnedTitle);
        Assert.Equal(300, (await GetHubAsync()).GetProperty("money").GetInt32());
    }

    [PostgresFact]
    public async Task Two_purchases_at_once_cant_spend_the_same_money()
    {
        // Enough for one of the two, not both
        await GiveMoneyAsync(200);

        var responses = await Task.WhenAll(
            _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = CarbonRod }),
            _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = BraidedLine }));

        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
        var money = (await GetHubAsync()).GetProperty("money").GetInt32();
        Assert.True(money is 0 or 50, $"Money was {money}");
    }

    [PostgresFact]
    public async Task Buying_unknown_equipment_returns_404()
    {
        var response = await _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = int.MaxValue });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // ---------- Equipment in the game ----------

    [PostgresFact]
    public async Task Cast_returns_the_gear_and_the_line_makes_the_fight_easier()
    {
        await using var level = await TestLevel.CreateAsync(_factory);
        await GiveMoneyAsync(200);
        await _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = BraidedLine });
        await _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = Nightcrawler });

        var response = await _client.PostAsJsonAsync("/api/casts", Cast(level.LevelId));

        var gear = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("gear");
        Assert.Equal(0, gear.GetProperty("rodPower").GetInt32());
        Assert.Equal(1, gear.GetProperty("baitPower").GetInt32());
        Assert.Equal(1, gear.GetProperty("linePower").GetInt32());
        Assert.Equal(0.8, gear.GetProperty("fightStrength").GetDouble());
    }

    // ---------- Login and antiforgery ----------

    [Fact]
    public async Task Hub_requires_login()
    {
        var client = await TestPlayer.CreateClientWithTokenAsync(_factory);

        var responses = new[]
        {
            await client.GetAsync("/api/hub"),
            await client.PostAsJsonAsync("/api/hub/sell", new { catchIds = new[] { 1 } }),
            await client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = 1 }),
        };

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode));
    }

    [PostgresFact]
    public async Task Buying_without_antiforgery_token_returns_400()
    {
        await GiveMoneyAsync(500);
        _client.DefaultRequestHeaders.Remove(PlayerAccountExtensions.AntiforgeryHeaderName);

        var response = await _client.PostAsJsonAsync("/api/hub/buy", new { equipmentId = CarbonRod });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(500, (await GetHubAsync()).GetProperty("money").GetInt32());
    }

    // ---------- Helpers ----------

    // The test species weighs 1-3 kg and costs 10: 5 for the smallest, 15 for the biggest
    private static int ExpectedPrice(double weightKg) =>
        (int)Math.Round(10 * (0.5 + (weightKg - TestLevel.MinWeightKg) / (TestLevel.MaxWeightKg - TestLevel.MinWeightKg)),
            MidpointRounding.AwayFromZero);

    private async Task<JsonElement> GetHubAsync()
    {
        var response = await _client.GetAsync("/api/hub");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static JsonElement Equipment(JsonElement hub, int id) =>
        hub.GetProperty("equipment").EnumerateArray().Single(e => e.GetProperty("id").GetInt32() == id);

    private async Task GiveMoneyAsync(int money)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>();
        await db.Players.Where(p => p.Id == _player.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.Money, money));
    }

    // A cast on the level followed by the end of the fight. Returns the catch and the fish's weight.
    private async Task<(int CatchId, double WeightKg)> CatchFishAsync(int levelId, string result = "caught")
    {
        var cast = await (await _client.PostAsJsonAsync("/api/casts", Cast(levelId))).Content.ReadFromJsonAsync<JsonElement>();
        var castId = cast.GetProperty("id").GetInt32();
        var weightKg = cast.GetProperty("fish").GetProperty("weightKg").GetDouble();

        var response = await _client.PostAsJsonAsync("/api/catches", new { castId, result });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var saved = await response.Content.ReadFromJsonAsync<JsonElement>();
        return (saved.GetProperty("id").GetInt32(), weightKg);
    }

    private static object Cast(int levelId) => new
    {
        zone = "green",
        strength = 0.6,
        castAt = "2026-12-01T11:00:00Z",
        levelId,
    };

    private static async Task AssertProblemAsync(HttpResponseMessage response, HttpStatusCode status, string title)
    {
        Assert.Equal(status, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(title, problem.GetProperty("title").GetString());
    }
}
