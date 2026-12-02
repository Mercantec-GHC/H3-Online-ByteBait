// The aquarium's calls to /api/aquarium (see docs/api-contract.md, "Akvarium")
using System.Net;
using System.Net.Http.Json;
using ByteBait.Client.Api;

namespace ByteBait.Client.Aquarium;

public sealed class AquariumClient(HttpClient http)
{
    public Task<PlayerAquarium?> GetAsync() =>
        http.GetFromJsonAsync("api/aquarium", ApiJsonContext.Default.PlayerAquarium);

    // Null when the aquarium isn't shared (anymore) or the code is wrong. Works without login.
    public async Task<SharedAquarium?> GetSharedAsync(string shareCode)
    {
        using var response = await http.GetAsync($"api/aquarium/shared/{Uri.EscapeDataString(shareCode)}");
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            return null;
        }

        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync(ApiJsonContext.Default.SharedAquarium);
    }

    // The four below return null when it worked
    public Task<ApiError?> KeepAsync(int catchId) =>
        SendAsync(HttpMethod.Post, "api/aquarium", JsonContent.Create(new KeepFishRequest(catchId), ApiJsonContext.Default.KeepFishRequest));

    public Task<ApiError?> RemoveAsync(int catchId) => SendAsync(HttpMethod.Delete, $"api/aquarium/{catchId}");

    public Task<ApiError?> ShareAsync() => SendAsync(HttpMethod.Post, "api/aquarium/share");

    public Task<ApiError?> StopSharingAsync() => SendAsync(HttpMethod.Delete, "api/aquarium/share");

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
