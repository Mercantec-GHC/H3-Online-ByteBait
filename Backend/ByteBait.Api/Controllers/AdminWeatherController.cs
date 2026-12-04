using ByteBait.Api.Dtos;
using ByteBait.Api.Weather;
using ByteBait.Data.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ByteBait.Api.Controllers;

// Set the weather on a lane by hand, so the weather's effects can be shown whatever the real weather is.
// Only for the admin role, and only on Test-ByteBait (Staging) and locally: on Main-ByteBait every call answers 404.
[ApiController]
[Authorize(Roles = RoleNames.Admin)]
[Route("api/admin/weather")]
public class AdminWeatherController(WeatherService weather, WeatherOverrides overrides, TimeProvider time) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<AdminWeatherDto>>> List(CancellationToken cancellationToken)
    {
        if (!overrides.Allowed)
        {
            return NotAllowed();
        }

        var lanes = new List<AdminWeatherDto>();
        foreach (var lane in WeatherLanes.All)
        {
            lanes.Add(await LoadAsync(lane, cancellationToken));
        }

        return lanes;
    }

    [HttpPut("{laneId:int}")]
    public async Task<ActionResult<AdminWeatherDto>> Set(int laneId, SaveWeatherOverrideDto dto, CancellationToken cancellationToken)
    {
        if (!overrides.Allowed)
        {
            return NotAllowed();
        }

        if (WeatherLanes.Find(laneId) is not { } lane)
        {
            return LaneNotFound(laneId);
        }

        overrides.Set(laneId, dto.ToWeather(time.GetUtcNow().UtcDateTime));
        return await LoadAsync(lane, cancellationToken);
    }

    // Back to the real weather
    [HttpDelete("{laneId:int}")]
    public IActionResult Remove(int laneId)
    {
        if (!overrides.Allowed)
        {
            return NotAllowed();
        }

        if (WeatherLanes.Find(laneId) is null)
        {
            return LaneNotFound(laneId);
        }

        overrides.Remove(laneId);
        return NoContent();
    }

    private async Task<AdminWeatherDto> LoadAsync(WeatherLane lane, CancellationToken cancellationToken)
    {
        var real = await weather.GetRealAsync(lane, cancellationToken);
        var current = await weather.GetAsync(lane, cancellationToken);

        return new AdminWeatherDto(
            lane.LaneId,
            lane.City,
            real is null ? null : WeatherDto.From(real),
            current is { Overridden: true } ? WeatherDto.From(current) : null);
    }

    // The same answer as a route that doesn't exist, so Main-ByteBait doesn't even show that the feature is there
    private ObjectResult NotAllowed() => Problem(
        statusCode: StatusCodes.Status404NotFound,
        title: "Not found",
        detail: "Weather overrides are only available on Test-ByteBait.");

    private ObjectResult LaneNotFound(int laneId) => Problem(
        statusCode: StatusCodes.Status404NotFound,
        title: "Lane not found",
        detail: $"There is no lane with id {laneId}. Lanes are 1-4.");
}
