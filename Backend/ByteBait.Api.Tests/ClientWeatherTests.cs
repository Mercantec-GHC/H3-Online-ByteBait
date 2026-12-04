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

    [Fact]
    public void Weather_is_described_with_dots_on_a_Danish_machine()
    {
        var weather = new LaneWeather(3, "Ringkøbing", 7.4, 9.2, 15.1, 0.3, 61, true, DateTime.UtcNow, false, false,
            new WeatherEffects(true, true, false, 0.75, 0.5, 1.25, 1));

        Assert.Equal("Rain, 7.4 °C, wind 9.2 m/s (gusts 15.1), 0.3 mm, day", weather.Describe());
    }
}
