// The weather JSON from GET /api/lanes/{laneId}/weather (see docs/api-contract.md, "Vejr pr. bane").
// Used by the admin's weather override page, and by the game to show the weather.
using System.Globalization;

namespace ByteBait.Client.Weather;

// The server works the effects out (WeatherEffects in the API), so the game never has its own rules for them
public sealed record WeatherEffects(
    bool Windy,
    bool Rain,
    bool Storm,
    double GreenZoneScale,
    double BiteWaitScale,
    double BiteWindowScale,
    double FightStrength)
{
    // What the effects do to the game, in short, e.g. "Green zone 75 %, bites sooner"
    public string Describe()
    {
        var parts = new List<string>();
        if (GreenZoneScale < 1)
        {
            parts.Add(string.Create(CultureInfo.InvariantCulture, $"green zone {GreenZoneScale * 100:0} %"));
        }

        if (Rain)
        {
            parts.Add("bites sooner");
        }

        if (Storm)
        {
            parts.Add(string.Create(CultureInfo.InvariantCulture, $"bigger fish, fights ×{FightStrength:0.##}"));
        }

        if (parts.Count == 0)
        {
            return "No effect";
        }

        parts[0] = char.ToUpperInvariant(parts[0][0]) + parts[0][1..];
        return string.Join(", ", parts);
    }
}

// Stale: Open-Meteo didn't answer, so it's the last weather the server got.
// Overridden: the admin has set the weather by hand (only on Test-ByteBait).
public sealed record LaneWeather(
    int LaneId,
    string City,
    double Temperature,
    double WindSpeed,
    double WindGusts,
    double Precipitation,
    int WeatherCode,
    bool IsDay,
    DateTime ObservedAt,
    bool Stale,
    bool Overridden,
    WeatherEffects Effects)
{
    // e.g. "Rain, 7.4 °C, wind 9.2 m/s (gusts 15.1), 0.3 mm, day"
    public string Describe() => string.Create(CultureInfo.InvariantCulture,
        $"{WeatherCodes.Describe(WeatherCode)}, {Temperature:0.#} °C, wind {WindSpeed:0.#} m/s (gusts {WindGusts:0.#}), " +
        $"{Precipitation:0.#} mm, {(IsDay ? "day" : "night")}");

    // What the game's JavaScript needs (fishing-game.js, setWeather)
    public GameWeather ForGame() => new(
        IsDay, Effects.Windy, Effects.Rain, Effects.Storm,
        Effects.GreenZoneScale, Effects.BiteWaitScale, Effects.BiteWindowScale);
}

// Sent to the game: the scene follows IsDay, Windy, Rain and Storm, the casting meter GreenZoneScale and the bite
// the two bite scales. A record, so the game is only told when something actually changed.
public sealed record GameWeather(
    bool IsDay, bool Windy, bool Rain, bool Storm, double GreenZoneScale, double BiteWaitScale, double BiteWindowScale);

public static class WeatherCodes
{
    // The WMO weather codes Open-Meteo sends, in words
    public static string Describe(int code) => code switch
    {
        0 => "Clear sky",
        1 => "Mainly clear",
        2 => "Partly cloudy",
        3 => "Overcast",
        45 or 48 => "Fog",
        >= 51 and <= 57 => "Drizzle",
        >= 61 and <= 67 => "Rain",
        >= 71 and <= 77 => "Snow",
        >= 80 and <= 82 => "Rain showers",
        85 or 86 => "Snow showers",
        >= 95 and <= 99 => "Thunderstorm",
        _ => $"Weather code {code}",
    };
}
