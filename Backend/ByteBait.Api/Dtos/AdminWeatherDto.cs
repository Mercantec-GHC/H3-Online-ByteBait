using System.ComponentModel.DataAnnotations;
using ByteBait.Api.Weather;

namespace ByteBait.Api.Dtos;

// The weather override in the admin panel (see docs/api-contract.md, "Vejr-override"). Only on Test-ByteBait.

// Real: the weather from Open-Meteo (null if it has never answered). Override: the admin's weather, or null.
// The game uses Override when there is one, otherwise Real.
public record AdminWeatherDto(int LaneId, string City, WeatherDto? Real, WeatherDto? Override);

// Request body for PUT /api/admin/weather/{laneId}. The same values Open-Meteo gives, so the effects are worked out
// exactly like for the real weather (WeatherEffects.From).
public class SaveWeatherOverrideDto
{
    [Required]
    [Range(-50.0, 50.0, ErrorMessage = "Temperature must be between -50 and 50 °C.")]
    public double? Temperature { get; set; }

    [Required]
    [Range(0.0, 60.0, ErrorMessage = "Wind speed must be between 0 and 60 m/s.")]
    public double? WindSpeed { get; set; }

    [Required]
    [Range(0.0, 80.0, ErrorMessage = "Wind gusts must be between 0 and 80 m/s.")]
    public double? WindGusts { get; set; }

    [Required]
    [Range(0.0, 100.0, ErrorMessage = "Precipitation must be between 0 and 100 mm.")]
    public double? Precipitation { get; set; }

    // WMO weather code, as Open-Meteo sends it (0 clear, 61 rain, 95 thunderstorm, ...)
    [Required]
    [Range(0, 99, ErrorMessage = "The weather code must be a WMO code between 0 and 99.")]
    public int? WeatherCode { get; set; }

    [Required]
    public bool? IsDay { get; set; }

    public CurrentWeather ToWeather(DateTime observedAt) => new(
        Temperature!.Value,
        WindSpeed!.Value,
        WindGusts!.Value,
        Precipitation!.Value,
        WeatherCode!.Value,
        IsDay!.Value,
        observedAt);
}
