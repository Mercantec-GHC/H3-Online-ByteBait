// The lane's weather for the game (GET /api/lanes/{laneId}/weather, see docs/api-contract.md, "Vejr pr. bane")
using System.Net.Http.Json;
using ByteBait.Client.Api;

namespace ByteBait.Client.Weather;

public sealed class WeatherClient(HttpClient http)
{
    // How often the game asks again. The server answers from its cache (10 minutes per town), so this never
    // calls Open-Meteo more often. It is short so an admin override shows up in the game within seconds.
    public static readonly TimeSpan RefreshInterval = TimeSpan.FromSeconds(15);

    // Null when the server has no weather (503) or can't be reached. The game then plays in clear weather.
    public async Task<LaneWeather?> GetAsync(int laneId, CancellationToken cancellationToken)
    {
        try
        {
            using var response = await http.GetAsync($"api/lanes/{laneId}/weather", cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return null;
            }

            return await response.Content.ReadFromJsonAsync(ApiJsonContext.Default.LaneWeather, cancellationToken);
        }
        catch (Exception ex) when (ApiError.IsConnectionError(ex) && !cancellationToken.IsCancellationRequested)
        {
            return null;
        }
    }
}
