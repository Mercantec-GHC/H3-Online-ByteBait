using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Api.Weather;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace ByteBait.Api.Tests;

// The admin's weather override (only on Test-ByteBait). No database needed: Open-Meteo is played by FakeApi.
public class WeatherOverrideTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string OpenMeteoJson = """
        {
          "current": {
            "time": "2026-11-18T10:15",
            "temperature_2m": 7.4,
            "precipitation": 0.0,
            "weather_code": 1,
            "wind_speed_10m": 2.0,
            "wind_gusts_10m": 4.0,
            "is_day": 1
          }
        }
        """;

    // Storm at night: 16 m/s wind and thunder (code 95)
    private static readonly CurrentWeather Storm = new(3.0, 16.0, 25.0, 4.0, 95, false, new DateTime(2026, 12, 4, 20, 0, 0, DateTimeKind.Utc));

    private static WeatherLane Lane(int laneId) => WeatherLanes.Find(laneId)!;

    private static WeatherService CreateService(WeatherOverrides overrides)
    {
        var services = new ServiceCollection();
        services.AddHttpClient(OpenMeteoClient.HttpClientName, client => client.BaseAddress = new Uri("https://open-meteo.test/"))
            .ConfigurePrimaryHttpMessageHandler(() => new FakeApi(
                FakeApi.Answer(HttpStatusCode.OK, OpenMeteoJson),
                FakeApi.Answer(HttpStatusCode.OK, OpenMeteoJson)));
        var httpClientFactory = services.BuildServiceProvider().GetRequiredService<IHttpClientFactory>();

        return new WeatherService(
            new OpenMeteoClient(httpClientFactory), overrides, TimeProvider.System, NullLogger<WeatherService>.Instance);
    }

    // ---------- WeatherOverrides ----------

    [Fact]
    public void Override_can_be_set_and_removed_when_allowed()
    {
        var overrides = new WeatherOverrides(allowed: true);

        overrides.Set(2, Storm);

        Assert.True(overrides.TryGet(2, out var weather));
        Assert.Equal(Storm, weather);
        Assert.False(overrides.TryGet(1, out _));

        Assert.True(overrides.Remove(2));
        Assert.False(overrides.TryGet(2, out _));
    }

    [Fact]
    public void Override_cannot_be_set_on_Main_ByteBait()
    {
        var overrides = new WeatherOverrides(allowed: false);

        Assert.False(overrides.Allowed);
        Assert.Throws<InvalidOperationException>(() => overrides.Set(2, Storm));
        Assert.False(overrides.TryGet(2, out _));
    }

    // ---------- WeatherService ----------

    [Fact]
    public async Task Game_gets_the_override_and_the_admin_can_still_see_the_real_weather()
    {
        var overrides = new WeatherOverrides(allowed: true);
        var service = CreateService(overrides);
        overrides.Set(2, Storm);

        var game = await service.GetAsync(Lane(2), CancellationToken.None);
        var real = await service.GetRealAsync(Lane(2), CancellationToken.None);

        Assert.NotNull(game);
        Assert.True(game.Overridden);
        Assert.False(game.Stale);
        Assert.Equal(Storm, game.Weather);

        Assert.NotNull(real);
        Assert.False(real.Overridden);
        Assert.Equal(2.0, real.Weather.WindSpeed);
    }

    [Fact]
    public async Task Other_lanes_keep_the_real_weather()
    {
        var overrides = new WeatherOverrides(allowed: true);
        var service = CreateService(overrides);
        overrides.Set(2, Storm);

        var lane1 = await service.GetAsync(Lane(1), CancellationToken.None);

        Assert.NotNull(lane1);
        Assert.False(lane1.Overridden);
        Assert.Equal(2.0, lane1.Weather.WindSpeed);
    }

    [Fact]
    public async Task Removing_the_override_gives_the_real_weather_again()
    {
        var overrides = new WeatherOverrides(allowed: true);
        var service = CreateService(overrides);
        overrides.Set(2, Storm);
        await service.GetAsync(Lane(2), CancellationToken.None);

        overrides.Remove(2);
        var weather = await service.GetAsync(Lane(2), CancellationToken.None);

        Assert.NotNull(weather);
        Assert.False(weather.Overridden);
        Assert.Equal(2.0, weather.Weather.WindSpeed);
    }

    // ---------- GET /api/lanes/{laneId}/weather ----------

    [Fact]
    public async Task Weather_endpoint_shows_the_override_and_its_effects()
    {
        var overrides = new WeatherOverrides(allowed: true);
        overrides.Set(2, Storm);
        var client = factory.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services => services.AddSingleton(overrides))).CreateClient();

        var response = await client.GetAsync("/api/lanes/2/weather");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(body.GetProperty("overridden").GetBoolean());
        Assert.False(body.GetProperty("stale").GetBoolean());
        Assert.Equal(16.0, body.GetProperty("windSpeed").GetDouble());
        Assert.False(body.GetProperty("isDay").GetBoolean());

        // The same effects as real storm weather (WeatherEffects.From)
        var effects = body.GetProperty("effects");
        Assert.True(effects.GetProperty("storm").GetBoolean());
        Assert.True(effects.GetProperty("rain").GetBoolean());
        Assert.Equal(0.5, effects.GetProperty("greenZoneScale").GetDouble());
        Assert.Equal(1.5, effects.GetProperty("fightStrength").GetDouble());
    }
}
