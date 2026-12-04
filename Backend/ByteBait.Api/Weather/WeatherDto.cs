namespace ByteBait.Api.Weather;

// Response body for GET /api/lanes/{laneId}/weather (see docs/api-contract.md).
// The raw weather and its effects on the game (S3.4), so the game can show the green zone before the cast.
public record WeatherDto(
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
    // True when the admin has set the weather by hand (only on Test-ByteBait), so the game can say it isn't real
    bool Overridden,
    WeatherEffects Effects)
{
    public static WeatherDto From(LaneWeather result) => new(
        result.Lane.LaneId,
        result.Lane.City,
        result.Weather.Temperature,
        result.Weather.WindSpeed,
        result.Weather.WindGusts,
        result.Weather.Precipitation,
        result.Weather.WeatherCode,
        result.Weather.IsDay,
        result.Weather.ObservedAt,
        result.Stale,
        result.Overridden,
        WeatherEffects.From(result.Weather));
}
