// The hub's calls to /api/hub (see docs/api-contract.md, "Hub")
using System.Net.Http.Json;
using ByteBait.Client.Api;

namespace ByteBait.Client.Hub;

public sealed class HubClient(HttpClient http)
{
    // Throws on a connection error (see ApiError.IsConnectionError), so the page can offer to try again
    public async Task<HubState> GetAsync() =>
        await http.GetFromJsonAsync("api/hub", ApiJsonContext.Default.HubState)
        ?? throw new HttpRequestException("The hub answered without a body.");

    // Both return the new hub when it worked, or the error to show
    public Task<(HubState? Hub, ApiError? Error)> SellAsync(IEnumerable<int> catchIds) =>
        SendAsync("api/hub/sell", JsonContent.Create(new SellRequest([.. catchIds]), ApiJsonContext.Default.SellRequest));

    public Task<(HubState? Hub, ApiError? Error)> BuyAsync(int equipmentId) =>
        SendAsync("api/hub/buy", JsonContent.Create(new BuyRequest(equipmentId), ApiJsonContext.Default.BuyRequest));

    private async Task<(HubState?, ApiError?)> SendAsync(string url, HttpContent content)
    {
        try
        {
            using var response = await http.SendWithTokenAsync(HttpMethod.Post, url, content);
            if (!response.IsSuccessStatusCode)
            {
                return (null, await ApiError.FromAsync(response));
            }

            return (await response.Content.ReadFromJsonAsync(ApiJsonContext.Default.HubState), null);
        }
        catch (Exception ex) when (ApiError.IsConnectionError(ex))
        {
            return (null, ApiError.NoConnection);
        }
    }
}
