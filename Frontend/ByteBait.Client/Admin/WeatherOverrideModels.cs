// The weather override page's JSON (/api/admin/weather, see docs/api-contract.md, "Vejr-override"). Only on Test-ByteBait.
using System.ComponentModel.DataAnnotations;
using ByteBait.Client.Weather;

namespace ByteBait.Client.Admin;

// Real: the weather from Open-Meteo (null if it never answered). Override: the admin's weather, or null.
public sealed record AdminLaneWeather(int LaneId, string City, LaneWeather? Real, LaneWeather? Override);

public sealed record WeatherOverrideRequest(
    double Temperature, double WindSpeed, double WindGusts, double Precipitation, int WeatherCode, bool IsDay);

// The override form. Same limits as the API (SaveWeatherOverrideDto), so mistakes show before anything is sent.
public sealed class WeatherOverrideForm
{
    public int LaneId { get; set; } = 1;

    [Range(-50.0, 50.0, ErrorMessage = "Temperature must be between -50 and 50 °C.")]
    public double Temperature { get; set; }

    [Range(0.0, 60.0, ErrorMessage = "Wind speed must be between 0 and 60 m/s.")]
    public double WindSpeed { get; set; }

    [Range(0.0, 80.0, ErrorMessage = "Wind gusts must be between 0 and 80 m/s.")]
    public double WindGusts { get; set; }

    [Range(0.0, 100.0, ErrorMessage = "Precipitation must be between 0 and 100 mm.")]
    public double Precipitation { get; set; }

    [Range(0, 99, ErrorMessage = "The weather code must be a WMO code between 0 and 99.")]
    public int WeatherCode { get; set; }

    public bool IsDay { get; set; } = true;

    // Quick buttons for the demo. Each one gives one effect, with the limits from WeatherEffects in the API:
    // windy from 6 m/s, very windy from 11 m/s, storm from 14 m/s or code 95-99, rain over 0.1 mm.
    public static readonly IReadOnlyList<WeatherPreset> Presets =
    [
        new("Clear", 12, 2, 4, 0, 0, true),
        new("Windy", 10, 8, 13, 0, 3, true),
        new("Very windy", 8, 12, 18, 0, 3, true),
        new("Rain", 9, 3, 6, 2.5, 63, true),
        new("Storm", 7, 16, 25, 4, 95, true),
        new("Night", 4, 2, 4, 0, 0, false),
    ];

    public void Use(WeatherPreset preset)
    {
        Temperature = preset.Temperature;
        WindSpeed = preset.WindSpeed;
        WindGusts = preset.WindGusts;
        Precipitation = preset.Precipitation;
        WeatherCode = preset.WeatherCode;
        IsDay = preset.IsDay;
    }

    // Starts the form from the weather the lane has now, so the admin only changes what they want to
    public void Use(LaneWeather weather)
    {
        Temperature = weather.Temperature;
        WindSpeed = weather.WindSpeed;
        WindGusts = weather.WindGusts;
        Precipitation = weather.Precipitation;
        WeatherCode = weather.WeatherCode;
        IsDay = weather.IsDay;
    }

    public WeatherOverrideRequest ToRequest() =>
        new(Temperature, WindSpeed, WindGusts, Precipitation, WeatherCode, IsDay);
}

public sealed record WeatherPreset(
    string Name, double Temperature, double WindSpeed, double WindGusts, double Precipitation, int WeatherCode, bool IsDay);
