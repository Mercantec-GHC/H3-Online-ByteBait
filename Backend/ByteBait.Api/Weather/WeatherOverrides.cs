using System.Collections.Concurrent;

namespace ByteBait.Api.Weather;

// Weather the admin has set by hand for a lane, so a demo or a test doesn't depend on the real weather.
// Only allowed in Development and Staging (Test-ByteBait). In Production (Main-ByteBait) the game always uses
// the real weather, and the admin endpoints answer 404.
// Kept in memory until the admin removes it or the container restarts. One API instance, like the Oplà relay.
// Registered as a singleton, so all requests see the same overrides.
public class WeatherOverrides(bool allowed)
{
    private readonly ConcurrentDictionary<int, CurrentWeather> _byLane = new();

    public bool Allowed => allowed;

    public bool TryGet(int laneId, out CurrentWeather weather)
    {
        if (allowed && _byLane.TryGetValue(laneId, out var found))
        {
            weather = found;
            return true;
        }

        weather = null!;
        return false;
    }

    public void Set(int laneId, CurrentWeather weather)
    {
        if (!allowed)
        {
            throw new InvalidOperationException("Weather overrides are only allowed in Development and Staging.");
        }

        _byLane[laneId] = weather;
    }

    // False if the lane had no override
    public bool Remove(int laneId) => _byLane.TryRemove(laneId, out _);
}
