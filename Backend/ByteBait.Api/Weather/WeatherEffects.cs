namespace ByteBait.Api.Weather;

// How the weather in the lane's town changes the game (S3.4, product description "Vejr fra Open-Meteo"):
// - Wind makes the green zone in the casting meter smaller
// - Rain gives more bites: the fish bites sooner and the bite lasts a little longer
// - Storm gives bigger fish but harder fights
// The server works the effects out, so the game and the fish picker always agree on them.
// The game shrinks the green zone, shortens the wait for a bite and makes the fight harder.
// The server picks the bigger fish itself (FishPicker), so the game can't cheat.
public record WeatherEffects(
    bool Windy,
    bool Rain,
    bool Storm,
    // The green zone's width compared to calm weather: 1.0, 0.75 or 0.5
    double GreenZoneScale,
    // The waits before the bite (and between the nibbles) are multiplied by this: 1.0, or 0.5 in rain
    double BiteWaitScale,
    // The time the bite lasts is multiplied by this: 1.0, or 1.25 in rain
    double BiteWindowScale,
    // How much harder the fish pulls in the fight: 1.0, or 1.5 in storm
    double FightStrength)
{
    // BESLUTNING (Bjarke, S3.4): the limits below. Wind and gusts are in m/s, rain in mm.
    public const double WindyFrom = 6;
    public const double VeryWindyFrom = 11;
    public const double StormWindFrom = 14;
    public const double RainFrom = 0.1;

    // Clear weather, also used when there is no weather for the lane (Open-Meteo never answered)
    public static readonly WeatherEffects None = new(
        Windy: false, Rain: false, Storm: false,
        GreenZoneScale: 1.0, BiteWaitScale: 1.0, BiteWindowScale: 1.0, FightStrength: 1.0);

    public static WeatherEffects From(CurrentWeather weather)
    {
        var windy = weather.WindSpeed >= WindyFrom;
        var rain = weather.Precipitation > RainFrom || IsRainCode(weather.WeatherCode);
        var storm = weather.WindSpeed >= StormWindFrom || IsThunderCode(weather.WeatherCode);

        return new WeatherEffects(
            windy,
            rain,
            storm,
            GreenZoneScale: weather.WindSpeed >= VeryWindyFrom ? 0.5 : windy ? 0.75 : 1.0,
            BiteWaitScale: rain ? 0.5 : 1.0,
            BiteWindowScale: rain ? 1.25 : 1.0,
            FightStrength: storm ? 1.5 : 1.0);
    }

    // WMO codes from Open-Meteo: 51-57 drizzle, 61-67 rain, 80-82 rain showers. Snow (71-77, 85-86) is not rain.
    private static bool IsRainCode(int code) => code is >= 51 and <= 67 or >= 80 and <= 82;

    // 95 thunderstorm, 96 and 99 thunderstorm with hail
    private static bool IsThunderCode(int code) => code is >= 95 and <= 99;
}
