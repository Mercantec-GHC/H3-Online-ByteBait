using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Api.Controllers;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ByteBait.Api.Tests;

// /api/admin/catch-chances, /api/admin/equipment and /api/admin/levels (S3.7).
// Equipment and levels are only changed on the test's own rows. The catch chances are shared by everything,
// so a test that changes them holds CatchChancesLock and puts the old values back before it lets go.
public sealed class AdminBalanceEndpointTests : IClassFixture<ApiFactory>, IAsyncLifetime
{
    private readonly ApiFactory _factory;
    private TestPlayer _admin = null!;
    private TestLevel _level = null!;
    private int _equipmentId;

    public AdminBalanceEndpointTests(ApiFactory factory)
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
        if (!ApiFactory.HasDatabase)
        {
            return;
        }

        _admin = await TestPlayer.RegisterAdminAsync(_factory);
        _level = await TestLevel.CreateAsync(_factory, withSpecies: false);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>();
        var equipment = new Equipment { Type = EquipmentType.Bait, Name = $"bait-{Guid.NewGuid():N}"[..30], Price = 25, Power = 1 };
        db.Add(equipment);
        await db.SaveChangesAsync();
        _equipmentId = equipment.Id;
    }

    public async Task DisposeAsync()
    {
        if (_admin is null)
        {
            return;
        }

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>();
            await db.Equipment.Where(e => e.Id == _equipmentId).ExecuteDeleteAsync();
        }

        await _level.DisposeAsync();
        await _admin.DisposeAsync();
    }

    private HttpClient Admin => _admin.Client;

    // ---------- Who may use it ----------

    [Theory]
    [InlineData("/api/admin/catch-chances")]
    [InlineData("/api/admin/equipment")]
    [InlineData("/api/admin/levels")]
    public async Task Balance_endpoints_require_login(string url)
    {
        var client = await TestPlayer.CreateClientWithTokenAsync(_factory);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(url)).StatusCode);
    }

    [PostgresFact]
    public async Task Balance_endpoints_return_403_without_the_admin_role()
    {
        await using var player = await TestPlayer.RegisterAsync(_factory);

        Assert.Equal(HttpStatusCode.Forbidden, (await player.Client.GetAsync("/api/admin/catch-chances")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await player.Client.GetAsync("/api/admin/equipment")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await player.Client.GetAsync("/api/admin/levels")).StatusCode);
    }

    // ---------- Catch chances ----------

    [PostgresFact]
    public async Task Catch_chances_list_both_rarities_and_all_three_zones()
    {
        var chances = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/catch-chances");

        Assert.Equal(["rare", "legendary"], chances.GetProperty("rarities").EnumerateArray().Select(r => r.GetProperty("rarity").GetString()));
        Assert.Equal(["red", "yellow", "green"], chances.GetProperty("zones").EnumerateArray().Select(z => z.GetProperty("zone").GetString()));
    }

    [PostgresFact]
    public async Task Saving_catch_chances_changes_them_and_returns_new_versions()
    {
        await using var chancesLock = await CatchChancesLock.TakeAsync(ApiFactory.ConnectionString!);
        var opened = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/catch-chances");
        try
        {
            var response = await Admin.PutAsJsonAsync("/api/admin/catch-chances", Chances(opened, rare: 0.21, green: 1.6));

            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var saved = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal(0.21, Rarity(saved, "rare").GetProperty("baseChance").GetDouble());
            Assert.Equal(1.6, Zone(saved, "green").GetProperty("multiplier").GetDouble());
            Assert.NotEqual(Rarity(opened, "rare").GetProperty("version").GetUInt32(), Rarity(saved, "rare").GetProperty("version").GetUInt32());
        }
        finally
        {
            // Back to the values the other tests expect, with the versions as they are now
            var current = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/catch-chances");
            var restored = await Admin.PutAsJsonAsync("/api/admin/catch-chances", Chances(
                current,
                rare: Rarity(opened, "rare").GetProperty("baseChance").GetDouble(),
                green: Zone(opened, "green").GetProperty("multiplier").GetDouble()));
            Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        }
    }

    // The data model's rule: common fish get what is left, so rare + legendary in the best zone
    // with the best bait can't pass 100 %. The shop's best bait has power 3: 1 + 0.25 x 3 = x1.75.
    [PostgresFact]
    public async Task Catch_chances_tell_how_much_the_best_bait_raises_them()
    {
        var chances = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/catch-chances");

        Assert.Equal(1.75, chances.GetProperty("bestBaitScale").GetDouble());
    }

    [PostgresFact]
    public async Task Chances_over_100_percent_in_the_best_zone_return_400()
    {
        var opened = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/catch-chances");

        // (0.5 + 0.05) x 2 x 1.75 = 192.5 %
        var response = await Admin.PutAsJsonAsync("/api/admin/catch-chances", Chances(opened, rare: 0.5, green: 2));

        var problem = await AssertValidationProblem(response, "rarities");
        Assert.Contains("192.5%", problem.GetProperty("errors").GetProperty("rarities")[0].GetString());
    }

    // Without bait this would be fine, but a player with the best bait would get no common fish at all
    [PostgresFact]
    public async Task Chances_that_only_pass_100_percent_with_the_best_bait_return_400()
    {
        var opened = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/catch-chances");

        // (0.4 + 0.05) x 1.5 = 67.5 % without bait, x 1.75 = 118.1 % with the best bait
        var response = await Admin.PutAsJsonAsync("/api/admin/catch-chances", Chances(opened, rare: 0.4));

        var problem = await AssertValidationProblem(response, "rarities");
        Assert.Contains("118.1%", problem.GetProperty("errors").GetProperty("rarities")[0].GetString());
    }

    [PostgresFact]
    public async Task Catch_chances_without_all_three_zones_return_400()
    {
        var opened = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/catch-chances");
        var body = Chances(opened);
        body["zones"] = ((List<object>)body["zones"]).Take(2).ToList();

        var response = await Admin.PutAsJsonAsync("/api/admin/catch-chances", body);

        await AssertValidationProblem(response, "zones");
    }

    [PostgresFact]
    public async Task Catch_chances_from_an_old_form_return_409_and_change_nothing()
    {
        var opened = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/catch-chances");

        var response = await Admin.PutAsJsonAsync("/api/admin/catch-chances", Chances(opened, rare: 0.22, versionOffset: 1));

        var problem = await AssertProblem(response, HttpStatusCode.Conflict);
        Assert.Equal(AdminCatchChancesController.ChancesChangedTitle, problem.GetProperty("title").GetString());
        var now = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/catch-chances");
        Assert.Equal(Rarity(opened, "rare").GetProperty("baseChance").GetDouble(), Rarity(now, "rare").GetProperty("baseChance").GetDouble());
    }

    // ---------- Equipment ----------

    [PostgresFact]
    public async Task Equipment_lists_every_item_with_its_price()
    {
        var equipment = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/equipment");

        var ours = equipment.EnumerateArray().Single(e => e.GetProperty("id").GetInt32() == _equipmentId);
        Assert.Equal(25, ours.GetProperty("price").GetInt32());
        Assert.Equal("bait", ours.GetProperty("type").GetString());
    }

    [PostgresFact]
    public async Task Saving_a_price_changes_it_and_returns_the_new_version()
    {
        var version = await EquipmentVersionAsync();

        var response = await Admin.PutAsJsonAsync($"/api/admin/equipment/{_equipmentId}", new { price = 60, version });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var saved = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(60, saved.GetProperty("price").GetInt32());
        Assert.Equal(saved.GetProperty("version").GetUInt32(), await EquipmentVersionAsync());
    }

    // Two admins open the same item. The first saves, so the second form is from before that save.
    [PostgresFact]
    public async Task A_price_from_an_old_form_returns_409_and_keeps_the_other_save()
    {
        var opened = await EquipmentVersionAsync();
        await Admin.PutAsJsonAsync($"/api/admin/equipment/{_equipmentId}", new { price = 80, version = opened });

        var response = await Admin.PutAsJsonAsync($"/api/admin/equipment/{_equipmentId}", new { price = 30, version = opened });

        var problem = await AssertProblem(response, HttpStatusCode.Conflict);
        Assert.Equal(AdminEquipmentController.EquipmentChangedTitle, problem.GetProperty("title").GetString());
        var now = (await Admin.GetFromJsonAsync<JsonElement>("/api/admin/equipment")).EnumerateArray()
            .Single(e => e.GetProperty("id").GetInt32() == _equipmentId);
        Assert.Equal(80, now.GetProperty("price").GetInt32());
    }

    [PostgresFact]
    public async Task A_negative_price_returns_400()
    {
        var response = await Admin.PutAsJsonAsync(
            $"/api/admin/equipment/{_equipmentId}", new { price = -1, version = await EquipmentVersionAsync() });

        await AssertValidationProblem(response, "price");
    }

    [PostgresFact]
    public async Task A_price_without_a_version_returns_400()
    {
        var response = await Admin.PutAsJsonAsync($"/api/admin/equipment/{_equipmentId}", new { price = 60 });

        await AssertValidationProblem(response, "version");
    }

    [PostgresFact]
    public async Task A_price_for_unknown_equipment_returns_404()
    {
        var response = await Admin.PutAsJsonAsync($"/api/admin/equipment/{int.MaxValue}", new { price = 60, version = 1 });

        await AssertProblem(response, HttpStatusCode.NotFound);
    }

    // ---------- Levels ----------

    [PostgresFact]
    public async Task Levels_are_listed_by_lane_with_the_seeded_levels_first()
    {
        var levels = await Admin.GetFromJsonAsync<JsonElement>("/api/admin/levels");

        var first = levels[0];
        Assert.Equal(1, first.GetProperty("laneNumber").GetInt32());
        Assert.Equal(1, first.GetProperty("number").GetInt32());
        Assert.Contains(levels.EnumerateArray(), l => l.GetProperty("id").GetInt32() == _level.LevelId);
    }

    [PostgresFact]
    public async Task Saving_required_fish_changes_it()
    {
        var response = await Admin.PutAsJsonAsync(
            $"/api/admin/levels/{_level.LevelId}", new { requiredFish = 4, version = await LevelVersionAsync() });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var scope = _factory.Services.CreateScope();
        var saved = await scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>().Levels.SingleAsync(l => l.Id == _level.LevelId);
        Assert.Equal(4, saved.RequiredFish);
    }

    [PostgresFact]
    public async Task Required_fish_from_an_old_form_returns_409()
    {
        var opened = await LevelVersionAsync();
        await Admin.PutAsJsonAsync($"/api/admin/levels/{_level.LevelId}", new { requiredFish = 6, version = opened });

        var response = await Admin.PutAsJsonAsync($"/api/admin/levels/{_level.LevelId}", new { requiredFish = 3, version = opened });

        var problem = await AssertProblem(response, HttpStatusCode.Conflict);
        Assert.Equal(AdminLevelsController.LevelChangedTitle, problem.GetProperty("title").GetString());
    }

    [PostgresFact]
    public async Task Zero_required_fish_returns_400()
    {
        var response = await Admin.PutAsJsonAsync(
            $"/api/admin/levels/{_level.LevelId}", new { requiredFish = 0, version = await LevelVersionAsync() });

        await AssertValidationProblem(response, "requiredFish");
    }

    [PostgresFact]
    public async Task Required_fish_for_an_unknown_level_returns_404()
    {
        var response = await Admin.PutAsJsonAsync($"/api/admin/levels/{int.MaxValue}", new { requiredFish = 3, version = 1 });

        await AssertProblem(response, HttpStatusCode.NotFound);
    }

    [PostgresFact]
    public async Task Balance_saves_without_antiforgery_token_return_400()
    {
        Admin.DefaultRequestHeaders.Remove(Players.PlayerAccountExtensions.AntiforgeryHeaderName);

        var response = await Admin.PutAsJsonAsync($"/api/admin/levels/{_level.LevelId}", new { requiredFish = 3, version = 1 });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    // ---------- Helpers ----------

    // The body for PUT /api/admin/catch-chances from what GET returned, with some values changed.
    // versionOffset makes every version wrong, like a form opened before another admin saved.
    private static Dictionary<string, object> Chances(JsonElement opened, double? rare = null, double? green = null, uint versionOffset = 0) => new()
    {
        ["rarities"] = opened.GetProperty("rarities").EnumerateArray().Select(r => (object)new
        {
            rarity = r.GetProperty("rarity").GetString(),
            baseChance = r.GetProperty("rarity").GetString() == "rare" && rare is { } newRare ? newRare : r.GetProperty("baseChance").GetDouble(),
            version = r.GetProperty("version").GetUInt32() + versionOffset,
        }).ToList(),
        ["zones"] = opened.GetProperty("zones").EnumerateArray().Select(z => (object)new
        {
            zone = z.GetProperty("zone").GetString(),
            multiplier = z.GetProperty("zone").GetString() == "green" && green is { } newGreen ? newGreen : z.GetProperty("multiplier").GetDouble(),
            version = z.GetProperty("version").GetUInt32() + versionOffset,
        }).ToList(),
    };

    private static JsonElement Rarity(JsonElement chances, string rarity) =>
        chances.GetProperty("rarities").EnumerateArray().Single(r => r.GetProperty("rarity").GetString() == rarity);

    private static JsonElement Zone(JsonElement chances, string zone) =>
        chances.GetProperty("zones").EnumerateArray().Single(z => z.GetProperty("zone").GetString() == zone);

    private async Task<uint> EquipmentVersionAsync() =>
        (await Admin.GetFromJsonAsync<JsonElement>("/api/admin/equipment")).EnumerateArray()
            .Single(e => e.GetProperty("id").GetInt32() == _equipmentId).GetProperty("version").GetUInt32();

    private async Task<uint> LevelVersionAsync() =>
        (await Admin.GetFromJsonAsync<JsonElement>("/api/admin/levels")).EnumerateArray()
            .Single(l => l.GetProperty("id").GetInt32() == _level.LevelId).GetProperty("version").GetUInt32();

    private static async Task<JsonElement> AssertProblem(HttpResponseMessage response, HttpStatusCode status)
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task<JsonElement> AssertValidationProblem(HttpResponseMessage response, string field)
    {
        var problem = await AssertProblem(response, HttpStatusCode.BadRequest);
        Assert.True(problem.GetProperty("errors").TryGetProperty(field, out _), problem.ToString());
        return problem;
    }
}
