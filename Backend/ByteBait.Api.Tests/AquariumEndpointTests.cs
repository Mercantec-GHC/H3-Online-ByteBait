using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ByteBait.Api.Tests;

// /api/aquarium and /api/aquarium/shared/{shareCode} (S3.6). Each test fishes on its own test level as its own player.
public sealed class AquariumEndpointTests : IClassFixture<ApiFactory>, IAsyncLifetime
{
    private readonly ApiFactory _factory;
    private TestPlayer _player = null!;
    private TestLevel _level = null!;

    public AquariumEndpointTests(ApiFactory factory)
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
            _level = await TestLevel.CreateAsync(_factory);
        }
    }

    // The level first: its casts and catches point to the player
    public async Task DisposeAsync()
    {
        if (_player is not null)
        {
            await _level.DisposeAsync();
            await _player.DisposeAsync();
        }
    }

    private HttpClient Player => _player.Client;

    [Theory]
    [InlineData("GET", "/api/aquarium")]
    [InlineData("POST", "/api/aquarium/share")]
    public async Task The_own_aquarium_requires_login(string method, string url)
    {
        var client = await TestPlayer.CreateClientWithTokenAsync(_factory);

        var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), url));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // ---------- Keep and show ----------

    [PostgresFact]
    public async Task A_caught_fish_can_be_kept_and_shows_species_size_place_and_time()
    {
        var catchId = await CatchFishAsync("caught");
        var before = await Player.GetFromJsonAsync<JsonElement>("/api/aquarium");
        Assert.Contains(before.GetProperty("canKeep").EnumerateArray(), f => f.GetProperty("catchId").GetInt32() == catchId);

        var response = await Player.PostAsJsonAsync("/api/aquarium", new { catchId });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var aquarium = await response.Content.ReadFromJsonAsync<JsonElement>();
        var fish = Assert.Single(aquarium.GetProperty("fish").EnumerateArray());
        Assert.Equal(catchId, fish.GetProperty("catchId").GetInt32());
        Assert.Equal(_level.Species!.Name, fish.GetProperty("name").GetString());
        Assert.Equal("common", fish.GetProperty("rarity").GetString());
        Assert.InRange(fish.GetProperty("weightKg").GetDouble(), TestLevel.MinWeightKg, TestLevel.MaxWeightKg);
        Assert.InRange(fish.GetProperty("lengthCm").GetDouble(), TestLevel.MinLengthCm, TestLevel.MaxLengthCm);
        Assert.Equal(_level.LaneNumber, fish.GetProperty("laneNumber").GetInt32());
        Assert.Equal(1, fish.GetProperty("levelNumber").GetInt32());
        Assert.True(fish.TryGetProperty("caughtAt", out _));
        Assert.Empty(aquarium.GetProperty("canKeep").EnumerateArray());
    }

    [PostgresFact]
    public async Task A_lost_fish_cant_be_kept()
    {
        var catchId = await CatchFishAsync("lost");

        await AssertProblem(await Player.PostAsJsonAsync("/api/aquarium", new { catchId }), HttpStatusCode.Conflict);
    }

    [PostgresFact]
    public async Task A_fish_already_in_the_aquarium_cant_be_kept_again()
    {
        var catchId = await CatchFishAsync("caught");
        await Player.PostAsJsonAsync("/api/aquarium", new { catchId });

        await AssertProblem(await Player.PostAsJsonAsync("/api/aquarium", new { catchId }), HttpStatusCode.Conflict);
    }

    // The hub sells fish (S3.5). A sold fish is gone, so it can't be kept, and it isn't offered either.
    [PostgresFact]
    public async Task A_sold_fish_cant_be_kept_and_isnt_offered()
    {
        var catchId = await CatchFishAsync("caught");
        using (var scope = _factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>().Catches
                .Where(c => c.Id == catchId)
                .ExecuteUpdateAsync(s => s.SetProperty(c => c.SoldAt, DateTime.UtcNow).SetProperty(c => c.SoldFor, 10));
        }

        await AssertProblem(await Player.PostAsJsonAsync("/api/aquarium", new { catchId }), HttpStatusCode.Conflict);
        var aquarium = await Player.GetFromJsonAsync<JsonElement>("/api/aquarium");
        Assert.DoesNotContain(aquarium.GetProperty("canKeep").EnumerateArray(), f => f.GetProperty("catchId").GetInt32() == catchId);
    }

    // Another player's fish gets the same answer as one that doesn't exist
    [PostgresFact]
    public async Task Another_players_fish_returns_404()
    {
        var catchId = await CatchFishAsync("caught");
        await using var other = await TestPlayer.RegisterAsync(_factory);

        await AssertProblem(await other.Client.PostAsJsonAsync("/api/aquarium", new { catchId }), HttpStatusCode.NotFound);
        await AssertProblem(await other.Client.PostAsJsonAsync("/api/aquarium", new { catchId = int.MaxValue }), HttpStatusCode.NotFound);
    }

    [PostgresFact]
    public async Task A_fish_taken_out_can_be_kept_or_sold_again()
    {
        var catchId = await CatchFishAsync("caught");
        await Player.PostAsJsonAsync("/api/aquarium", new { catchId });

        var response = await Player.DeleteAsync($"/api/aquarium/{catchId}");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var aquarium = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Empty(aquarium.GetProperty("fish").EnumerateArray());
        Assert.Contains(aquarium.GetProperty("canKeep").EnumerateArray(), f => f.GetProperty("catchId").GetInt32() == catchId);
        await AssertProblem(await Player.DeleteAsync($"/api/aquarium/{catchId}"), HttpStatusCode.NotFound);
    }

    [PostgresFact]
    public async Task Keeping_a_fish_without_antiforgery_token_returns_400()
    {
        var catchId = await CatchFishAsync("caught");
        Player.DefaultRequestHeaders.Remove(Players.PlayerAccountExtensions.AntiforgeryHeaderName);

        var response = await Player.PostAsJsonAsync("/api/aquarium", new { catchId });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    // ---------- Share ----------

    [PostgresFact]
    public async Task A_shared_aquarium_can_be_seen_without_login()
    {
        var catchId = await CatchFishAsync("caught");
        await Player.PostAsJsonAsync("/api/aquarium", new { catchId });
        var code = await ShareAsync();

        var anonymous = TestPlayer.CreateClient(_factory);
        var shared = await anonymous.GetFromJsonAsync<JsonElement>($"/api/aquarium/shared/{code}");

        Assert.Equal(_player.UserName, shared.GetProperty("userName").GetString());
        Assert.Equal(catchId, Assert.Single(shared.GetProperty("fish").EnumerateArray()).GetProperty("catchId").GetInt32());
        Assert.False(shared.TryGetProperty("canKeep", out _));
    }

    [PostgresFact]
    public async Task Sharing_twice_gives_the_same_link_and_the_code_is_in_the_aquarium()
    {
        var first = await ShareAsync();
        var second = await ShareAsync();

        Assert.Equal(10, first.Length);
        Assert.Equal(first, second);
        Assert.Equal(first, (await Player.GetFromJsonAsync<JsonElement>("/api/aquarium")).GetProperty("shareCode").GetString());
    }

    [PostgresFact]
    public async Task After_stopping_the_old_link_returns_404_and_sharing_again_gives_a_new_one()
    {
        var old = await ShareAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await Player.DeleteAsync("/api/aquarium/share")).StatusCode);

        await AssertProblem(await TestPlayer.CreateClient(_factory).GetAsync($"/api/aquarium/shared/{old}"), HttpStatusCode.NotFound);
        Assert.NotEqual(old, await ShareAsync());
    }

    [PostgresFact]
    public async Task An_unknown_share_code_returns_404()
    {
        var response = await TestPlayer.CreateClient(_factory).GetAsync("/api/aquarium/shared/NoSuchCode");

        await AssertProblem(response, HttpStatusCode.NotFound);
    }

    // ---------- Helpers ----------

    // A cast on the test level and its result. The test lane has one species, so the cast always hooks it.
    private async Task<int> CatchFishAsync(string result)
    {
        var cast = await Player.PostAsJsonAsync("/api/casts", new
        {
            zone = "green",
            strength = 0.8,
            castAt = "2026-12-02T09:15:30Z",
            levelId = _level.LevelId,
        });
        Assert.Equal(HttpStatusCode.Created, cast.StatusCode);
        var castId = (await cast.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();

        var caught = await Player.PostAsJsonAsync("/api/catches", new { castId, result });
        Assert.Equal(HttpStatusCode.Created, caught.StatusCode);
        return (await caught.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetInt32();
    }

    private async Task<string> ShareAsync()
    {
        var response = await Player.PostAsync("/api/aquarium/share", null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("shareCode").GetString()!;
    }

    private static async Task<JsonElement> AssertProblem(HttpResponseMessage response, HttpStatusCode status)
    {
        Assert.Equal(status, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}
