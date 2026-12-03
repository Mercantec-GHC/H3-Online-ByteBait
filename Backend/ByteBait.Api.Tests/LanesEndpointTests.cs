using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Api.Game;
using ByteBait.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ByteBait.Api.Tests;

// GET /api/lanes and the lock on levels (S3.2) with the seeded lanes 1-4. The rules themselves are in ProgressionTests.
// Every test runs as a new player, so nothing is cleared yet. Its casts are deleted with the player.
public sealed class LanesEndpointTests : IClassFixture<ApiFactory>, IAsyncLifetime
{
    // Seeded level ids (LevelSeed): lane 1 has levels 1 and 2, lane 2 has levels 3 and 4
    private const int Lane1Level1 = 1;
    private const int Lane1Level2 = 2;
    private const int Lane2Level1 = 3;

    private readonly ApiFactory _factory;
    private TestPlayer _player = null!;

    public LanesEndpointTests(ApiFactory factory)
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
        }
    }

    public async Task DisposeAsync()
    {
        if (_player is not null)
        {
            await _player.DisposeAsync();
        }
    }

    [PostgresFact]
    public async Task A_new_player_has_only_the_first_level_open()
    {
        var lanes = await SeededLanesAsync();

        Assert.Equal([1, 2, 3, 4], lanes.Select(l => l.GetProperty("number").GetInt32()));
        var first = lanes[0];
        Assert.Equal("Nordborg Sø", first.GetProperty("name").GetString());
        Assert.Equal("Nordborg", first.GetProperty("city").GetString());
        Assert.True(first.GetProperty("unlocked").GetBoolean());
        Assert.False(first.GetProperty("completed").GetBoolean());

        var levels = first.GetProperty("levels").EnumerateArray().ToList();
        Assert.Equal([1, 2], levels.Select(l => l.GetProperty("number").GetInt32()));
        Assert.Equal(0, levels[0].GetProperty("caughtFish").GetInt32());
        Assert.True(levels[0].GetProperty("requiredFish").GetInt32() > 0);
        Assert.True(levels[0].GetProperty("unlocked").GetBoolean());
        Assert.False(levels[1].GetProperty("unlocked").GetBoolean());

        Assert.All(lanes.Skip(1), lane =>
        {
            Assert.False(lane.GetProperty("unlocked").GetBoolean());
            Assert.All(lane.GetProperty("levels").EnumerateArray(), l => Assert.False(l.GetProperty("unlocked").GetBoolean()));
        });
    }

    [PostgresFact]
    public async Task A_locked_level_cant_be_started_or_fished_on()
    {
        var start = await _player.Client.PostAsync($"/api/levels/{Lane1Level2}/start", null);
        await AssertLockedAsync(start);

        var cast = await _player.Client.PostAsJsonAsync("/api/casts", Cast(Lane2Level1));
        await AssertLockedAsync(cast);
    }

    [PostgresFact]
    public async Task A_practice_cast_without_a_level_is_never_locked()
    {
        var response = await _player.Client.PostAsJsonAsync("/api/casts", Cast(levelId: null));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    [PostgresFact]
    public async Task Clearing_level_1_opens_level_2()
    {
        var required = (await SeededLanesAsync())[0].GetProperty("levels")[0].GetProperty("requiredFish").GetInt32();

        for (var i = 0; i < required; i++)
        {
            await CatchFishAsync(Lane1Level1);
        }

        var lane = (await SeededLanesAsync())[0];
        var levels = lane.GetProperty("levels");
        Assert.Equal(required, levels[0].GetProperty("caughtFish").GetInt32());
        Assert.True(levels[0].GetProperty("completed").GetBoolean());
        Assert.True(levels[1].GetProperty("unlocked").GetBoolean());
        Assert.False(lane.GetProperty("completed").GetBoolean());

        var start = await _player.Client.PostAsync($"/api/levels/{Lane1Level2}/start", null);
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
    }

    [Fact]
    public async Task Lanes_require_login()
    {
        var client = TestPlayer.CreateClient(_factory);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/lanes")).StatusCode);
    }

    // ---------- Helpers ----------

    // Only the seeded lanes: other tests make their own lanes (TestLevel) in the same database
    private async Task<List<JsonElement>> SeededLanesAsync()
    {
        var lanes = await _player.Client.GetFromJsonAsync<JsonElement>("/api/lanes");
        return lanes.EnumerateArray().Where(l => l.GetProperty("number").GetInt32() is >= 1 and <= 4).ToList();
    }

    private async Task CatchFishAsync(int levelId)
    {
        var cast = await _player.Client.PostAsJsonAsync("/api/casts", Cast(levelId));
        Assert.Equal(HttpStatusCode.Created, cast.StatusCode);
        var castId = (await cast.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();

        var caught = await _player.Client.PostAsJsonAsync("/api/catches", new { castId, result = "caught" });
        Assert.Equal(HttpStatusCode.Created, caught.StatusCode);
    }

    private static async Task AssertLockedAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(Progression.LockedTitle, problem.GetProperty("title").GetString());
    }

    private static object Cast(int? levelId) => new
    {
        zone = "green",
        strength = 0.6,
        castAt = "2026-12-03T09:15:30Z",
        levelId,
    };
}
