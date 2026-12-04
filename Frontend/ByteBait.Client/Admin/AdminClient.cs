// The admin panel's calls to /api/admin (see docs/api-contract.md, "Admin")
using System.Net;
using System.Net.Http.Json;
using ByteBait.Client.Api;

namespace ByteBait.Client.Admin;

public sealed class AdminClient(HttpClient http)
{
    // The 409 title when the form was opened before someone else saved (AdminSpeciesController.SpeciesChangedTitle)
    public const string SpeciesChangedTitle = "Species has changed";

    public async Task<List<Species>> GetSpeciesAsync() =>
        await http.GetFromJsonAsync("api/admin/species", ApiJsonContext.Default.ListSpecies) ?? [];

    public async Task<List<AdminLane>> GetLanesAsync() =>
        await http.GetFromJsonAsync("api/admin/lanes", ApiJsonContext.Default.ListAdminLane) ?? [];

    // The three below return null when it worked
    public Task<ApiError?> CreateAsync(SpeciesForm form) =>
        SendAsync(HttpMethod.Post, "api/admin/species", JsonContent.Create(form, ApiJsonContext.Default.SpeciesForm));

    public Task<ApiError?> UpdateAsync(int id, SpeciesForm form) =>
        SendAsync(HttpMethod.Put, $"api/admin/species/{id}", JsonContent.Create(form, ApiJsonContext.Default.SpeciesForm));

    public Task<ApiError?> DeleteAsync(int id) => SendAsync(HttpMethod.Delete, $"api/admin/species/{id}");

    // ---------- Balance (S3.7) ----------

    // The 409 titles when a form was opened before someone else saved (AdminCatchChancesController and friends)
    public const string ChancesChangedTitle = "Catch chances have changed";
    public const string EquipmentChangedTitle = "Equipment has changed";
    public const string LevelChangedTitle = "Level has changed";

    // True when the save was turned down because another admin saved first
    public static bool ChangedByAnotherAdmin(ApiError error) =>
        error.Title is SpeciesChangedTitle or ChancesChangedTitle or EquipmentChangedTitle or LevelChangedTitle;

    public async Task<CatchChances?> GetCatchChancesAsync() =>
        await http.GetFromJsonAsync("api/admin/catch-chances", ApiJsonContext.Default.CatchChances);

    public async Task<List<AdminEquipment>> GetEquipmentAsync() =>
        await http.GetFromJsonAsync("api/admin/equipment", ApiJsonContext.Default.ListAdminEquipment) ?? [];

    public async Task<List<AdminLevel>> GetLevelsAsync() =>
        await http.GetFromJsonAsync("api/admin/levels", ApiJsonContext.Default.ListAdminLevel) ?? [];

    // The three below return null when it worked
    public Task<ApiError?> SaveCatchChancesAsync(CatchChancesForm form) =>
        SendAsync(HttpMethod.Put, "api/admin/catch-chances", JsonContent.Create(form.ToRequest(), ApiJsonContext.Default.CatchChances));

    public Task<ApiError?> SavePriceAsync(AdminEquipment equipment, int price) =>
        SendAsync(HttpMethod.Put, $"api/admin/equipment/{equipment.Id}",
            JsonContent.Create(new EquipmentPriceRequest(price, equipment.Version), ApiJsonContext.Default.EquipmentPriceRequest));

    public Task<ApiError?> SaveRequiredFishAsync(AdminLevel level, int requiredFish) =>
        SendAsync(HttpMethod.Put, $"api/admin/levels/{level.Id}",
            JsonContent.Create(new RequiredFishRequest(requiredFish, level.Version), ApiJsonContext.Default.RequiredFishRequest));

    // ---------- Statistics (S3.8) ----------

    public async Task<CatchStats?> GetCatchStatsAsync() =>
        await http.GetFromJsonAsync("api/admin/stats/catches", ApiJsonContext.Default.CatchStats);

    // ---------- Weather override (only on Test-ByteBait) ----------

    // Null when the server doesn't allow overrides: Main-ByteBait answers 404, as if the endpoint wasn't there
    public async Task<List<AdminLaneWeather>?> GetWeatherAsync()
    {
        using var response = await http.GetAsync("api/admin/weather");
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }

        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync(ApiJsonContext.Default.ListAdminLaneWeather) ?? [];
    }

    // The two below return null when it worked
    public Task<ApiError?> SetWeatherAsync(WeatherOverrideForm form) =>
        SendAsync(HttpMethod.Put, $"api/admin/weather/{form.LaneId}",
            JsonContent.Create(form.ToRequest(), ApiJsonContext.Default.WeatherOverrideRequest));

    public Task<ApiError?> RemoveWeatherAsync(int laneId) => SendAsync(HttpMethod.Delete, $"api/admin/weather/{laneId}");

    private async Task<ApiError?> SendAsync(HttpMethod method, string url, HttpContent? content = null)
    {
        try
        {
            using var response = await http.SendWithTokenAsync(method, url, content);
            return response.IsSuccessStatusCode ? null : await ApiError.FromAsync(response);
        }
        catch (Exception ex) when (ApiError.IsConnectionError(ex))
        {
            return ApiError.NoConnection;
        }
    }
}
