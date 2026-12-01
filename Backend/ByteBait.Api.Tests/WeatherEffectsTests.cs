using ByteBait.Api.Weather;

namespace ByteBait.Api.Tests;

// The weather's effects on the game (S3.4). Pure logic, so no database or Open-Meteo is needed.
public class WeatherEffectsTests
{
    private static CurrentWeather Weather(double wind = 2, double rain = 0, int code = 0) =>
        new(Temperature: 8, WindSpeed: wind, WindGusts: wind * 1.5, Precipitation: rain, WeatherCode: code,
            IsDay: true, ObservedAt: new DateTime(2026, 12, 1, 10, 0, 0, DateTimeKind.Utc));

    [Fact]
    public void Calm_dry_weather_has_no_effects()
    {
        Assert.Equal(WeatherEffects.None, WeatherEffects.From(Weather()));
    }

    [Theory]
    [InlineData(5.9, false, 1.0)]
    [InlineData(6.0, true, 0.75)]
    [InlineData(10.9, true, 0.75)]
    [InlineData(11.0, true, 0.5)]
    [InlineData(20.0, true, 0.5)]
    public void Wind_makes_the_green_zone_smaller(double wind, bool windy, double greenZoneScale)
    {
        var effects = WeatherEffects.From(Weather(wind: wind));

        Assert.Equal(windy, effects.Windy);
        Assert.Equal(greenZoneScale, effects.GreenZoneScale);
    }

    [Theory]
    [InlineData(0.1, 0, false)] // a trace of rain is not rain
    [InlineData(0.2, 0, true)]
    [InlineData(0, 51, true)] // drizzle
    [InlineData(0, 61, true)] // rain
    [InlineData(0, 67, true)] // freezing rain
    [InlineData(0, 80, true)] // rain showers
    [InlineData(0, 82, true)]
    [InlineData(0, 71, false)] // snow
    [InlineData(0, 3, false)] // overcast
    public void Rain_makes_the_fish_bite_sooner(double precipitation, int code, bool rain)
    {
        var effects = WeatherEffects.From(Weather(rain: precipitation, code: code));

        Assert.Equal(rain, effects.Rain);
        Assert.Equal(rain ? 0.5 : 1.0, effects.BiteWaitScale);
        Assert.Equal(rain ? 1.25 : 1.0, effects.BiteWindowScale);
    }

    [Theory]
    [InlineData(13.9, 0, false)]
    [InlineData(14.0, 0, true)]
    [InlineData(3, 95, true)] // thunderstorm
    [InlineData(3, 99, true)] // thunderstorm with hail
    public void Storm_makes_the_fight_harder(double wind, int code, bool storm)
    {
        var effects = WeatherEffects.From(Weather(wind: wind, code: code));

        Assert.Equal(storm, effects.Storm);
        Assert.Equal(storm ? 1.5 : 1.0, effects.FightStrength);
    }

    [Fact]
    public void Thunderstorm_with_rain_and_wind_has_all_effects()
    {
        var effects = WeatherEffects.From(Weather(wind: 15, rain: 4, code: 95));

        Assert.Equal(new WeatherEffects(
            Windy: true, Rain: true, Storm: true,
            GreenZoneScale: 0.5, BiteWaitScale: 0.5, BiteWindowScale: 1.25, FightStrength: 1.5), effects);
    }
}
