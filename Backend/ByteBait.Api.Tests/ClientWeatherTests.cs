using System.Net;
using ByteBait.Client.Admin;
using ByteBait.Client.Weather;
using static ByteBait.Api.Tests.FakeApi;
using ServerWeather = ByteBait.Api.Weather;

namespace ByteBait.Api.Tests;

// The admin's Weather page (weather override, only on Test-ByteBait): reading the API's JSON, the quick buttons
// and the texts that describe the weather
public class ClientWeatherTests
{
    private const string LaneJson = """
        [{"laneId":1,"city":"Nordborg",
          "real":{"laneId":1,"city":"Nordborg","temperature":0.2,"windSpeed":1.4,"windGusts":2.8,"precipitation":0,
                  "weatherCode":3,"isDay":false,"observedAt":"2026-12-04T18:00:00Z","stale":false,"overridden":false,
                  "effects":{"windy":false,"rain":false,"storm":false,"greenZoneScale":1,"biteWaitScale":1,"biteWindowScale":1,"fightStrength":1}},
          "override":null}]
        """;

    [Fact]
    public async Task The_json_from_the_api_is_read()
    {
        var admin = new AdminClient(new FakeApi(Answer(HttpStatusCode.OK, LaneJson)).Client);

        var lanes = await admin.GetWeatherAsync();

        var lane = Assert.Single(lanes!);
        Assert.Equal("Nordborg", lane.City);
        Assert.Null(lane.Override);
        Assert.Equal(1.4, lane.Real!.WindSpeed);
        Assert.False(lane.Real.IsDay);
        Assert.Equal(1, lane.Real.Effects.GreenZoneScale);
    }

    // Main-ByteBait answers 404, and the page says the override is only on Test-ByteBait
    [Fact]
    public async Task Main_ByteBait_gives_null()
    {
        var admin = new AdminClient(new FakeApi(Answer(HttpStatusCode.NotFound, """{"title":"Not found"}""")).Client);

        Assert.Null(await admin.GetWeatherAsync());
    }

    [Theory]
    [InlineData("Clear", false, false, false, 1.0)]
    [InlineData("Windy", true, false, false, 0.75)]
    [InlineData("Very windy", true, false, false, 0.5)]
    [InlineData("Rain", false, true, false, 1.0)]
    [InlineData("Storm", true, true, true, 0.5)]
    [InlineData("Night", false, false, false, 1.0)]
    public void Each_quick_button_gives_its_effect_on_the_server(string name, bool windy, bool rain, bool storm, double greenZone)
    {
        var form = new WeatherOverrideForm();
        form.Use(WeatherOverrideForm.Presets.Single(p => p.Name == name));
        var request = form.ToRequest();

        var effects = ServerWeather.WeatherEffects.From(new ServerWeather.CurrentWeather(
            request.Temperature, request.WindSpeed, request.WindGusts, request.Precipitation,
            request.WeatherCode, request.IsDay, DateTime.UtcNow));

        Assert.Equal(windy, effects.Windy);
        Assert.Equal(rain, effects.Rain);
        Assert.Equal(storm, effects.Storm);
        Assert.Equal(greenZone, effects.GreenZoneScale);
        Assert.Equal(name != "Night", request.IsDay);
    }

    [Fact]
    public void Effects_are_described_in_short()
    {
        Assert.Equal("No effect", new WeatherEffects(false, false, false, 1, 1, 1, 1).Describe());
        Assert.Equal("Green zone 75 %, bites sooner", new WeatherEffects(true, true, false, 0.75, 0.5, 1.25, 1).Describe());
        Assert.Equal("Green zone 50 %, bites sooner, bigger fish, fights ×1.5",
            new WeatherEffects(true, true, true, 0.5, 0.5, 1.25, 1.5).Describe());
    }

    // ---------- The weather in the game ----------

    private const string StormJson = """
        {"laneId":1,"city":"Nordborg","temperature":7,"windSpeed":16,"windGusts":25,"precipitation":4,"weatherCode":95,
         "isDay":false,"observedAt":"2026-12-04T18:19:57Z","stale":false,"overridden":true,
         "effects":{"windy":true,"rain":true,"storm":true,"greenZoneScale":0.5,"biteWaitScale":0.5,"biteWindowScale":1.25,"fightStrength":1.5}}
        """;

    [Fact]
    public async Task Game_reads_the_lane_weather_and_passes_its_effects_on()
    {
        var client = new WeatherClient(new FakeApi(Answer(HttpStatusCode.OK, StormJson)).Client);

        var weather = await client.GetAsync(1, CancellationToken.None);

        Assert.NotNull(weather);
        Assert.True(weather.Overridden);
        Assert.Equal(new GameWeather(IsDay: false, Windy: true, Rain: true, Storm: true, 0.5, 0.5, 1.25), weather.ForGame());
    }

    // 503 when Open-Meteo never answered: the game plays in clear weather instead of failing
    [Fact]
    public async Task No_weather_from_the_server_gives_null()
    {
        var unavailable = new WeatherClient(new FakeApi(Answer(HttpStatusCode.ServiceUnavailable, """{"title":"Weather unavailable"}""")).Client);
        var timeout = new WeatherClient(new FakeApi(TimesOut).Client);

        Assert.Null(await unavailable.GetAsync(1, CancellationToken.None));
        Assert.Null(await timeout.GetAsync(1, CancellationToken.None));
    }

    // The game is only told about a change, so a new observedAt with the same weather doesn't redraw the scene
    [Fact]
    public void Same_effects_give_the_same_game_weather()
    {
        var effects = new WeatherEffects(false, false, false, 1, 1, 1, 1);
        var earlier = new LaneWeather(1, "Nordborg", 0.2, 1.4, 2.8, 0, 3, false, DateTime.UtcNow.AddMinutes(-10), false, false, effects);
        var later = earlier with { Temperature = 0.5, ObservedAt = DateTime.UtcNow };

        Assert.Equal(earlier.ForGame(), later.ForGame());
        Assert.NotEqual(earlier.ForGame(), (later with { IsDay = true }).ForGame());
    }

    [Fact]
    public void Weather_is_described_with_dots_on_a_Danish_machine()
    {
        var weather = new LaneWeather(3, "Ringkøbing", 7.4, 9.2, 15.1, 0.3, 61, true, DateTime.UtcNow, false, false,
            new WeatherEffects(true, true, false, 0.75, 0.5, 1.25, 1));

        Assert.Equal("Rain, 7.4 °C, wind 9.2 m/s (gusts 15.1), 0.3 mm, day", weather.Describe());
    }
}
