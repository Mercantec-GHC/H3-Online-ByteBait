using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ByteBait.Api.Tests;

// A cast on a level gets the weather's effects in the lane's town (S3.4).
// Its own class, so it gets its own host and the weather cache starts empty with a thunderstorm in Open-Meteo.
public sealed class CastWeatherTests : IClassFixture<ApiFactory>, IAsyncLifetime
{
    // Thunderstorm with heavy rain and 15 m/s wind: every effect at once
    private const string StormJson = """
        {
          "current": {
            "time": "2026-12-01T10:15",
            "temperature_2m": 6.0,
            "precipitation": 4.2,
            "weather_code": 95,
            "wind_speed_10m": 15.0,
            "wind_gusts_10m": 24.0,
            "is_day": 1
          }
        }
        """;

    // Seeded level 1 on lane 1 (Nordborg), which has a town and therefore weather
    private const int NordborgLevel = 1;

    private readonly ApiFactory _factory;
    private TestPlayer _player = null!;

    public CastWeatherTests(ApiFactory factory)
    {
        _factory = factory;
        _factory.OpenMeteo.RespondWith(StormJson);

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
    public async Task Cast_on_a_lane_in_a_storm_returns_the_weather_effects()
    {
        var response = await _player.Client.PostAsJsonAsync("/api/casts", Cast(NordborgLevel));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var effects = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("weatherEffects");
        Assert.True(effects.GetProperty("windy").GetBoolean());
        Assert.True(effects.GetProperty("rain").GetBoolean());
        Assert.True(effects.GetProperty("storm").GetBoolean());
        Assert.Equal(0.5, effects.GetProperty("greenZoneScale").GetDouble());
        Assert.Equal(0.5, effects.GetProperty("biteWaitScale").GetDouble());
        Assert.Equal(1.25, effects.GetProperty("biteWindowScale").GetDouble());
        Assert.Equal(1.5, effects.GetProperty("fightStrength").GetDouble());
    }

    [PostgresFact]
    public async Task Cast_on_a_lane_without_a_town_has_clear_weather()
    {
        // A test lane gets a new id, so it has no town and no weather
        await using var level = await TestLevel.CreateAsync(_factory);

        var response = await _player.Client.PostAsJsonAsync("/api/casts", Cast(level.LevelId));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var effects = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("weatherEffects");
        Assert.False(effects.GetProperty("storm").GetBoolean());
        Assert.Equal(1.0, effects.GetProperty("greenZoneScale").GetDouble());
        Assert.Equal(1.0, effects.GetProperty("fightStrength").GetDouble());
    }

    [PostgresFact]
    public async Task Cast_without_a_level_has_no_weather_effects()
    {
        var response = await _player.Client.PostAsJsonAsync("/api/casts", Cast(levelId: null));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(JsonValueKind.Null, body.GetProperty("weatherEffects").ValueKind);
    }

    private static object Cast(int? levelId) => new
    {
        zone = "green",
        strength = 0.6,
        castAt = "2026-12-01T10:16:00Z",
        levelId,
    };
}
