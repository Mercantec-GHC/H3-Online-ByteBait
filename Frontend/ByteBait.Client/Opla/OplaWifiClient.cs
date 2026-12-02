// The Oplà's WiFi token (S3.9, docs/api-contract.md "Oplà over WiFi")
using System.Net.Http.Json;
using ByteBait.Client.Api;

namespace ByteBait.Client.Opla;

public sealed record OplaTokenStatus(bool HasToken, DateTime? CreatedAt, bool Connected);

// The token is only in the answer to POST: afterwards the server keeps only its hash
public sealed record OplaToken(string Token, DateTime CreatedAt);

public sealed class OplaWifiClient(HttpClient http)
{
    private const string Url = "api/account/opla-token";

    // Throws on a connection error (see ApiError.IsConnectionError), so the page can offer to try again
    public async Task<OplaTokenStatus> GetStatusAsync() =>
        await http.GetFromJsonAsync(Url, ApiJsonContext.Default.OplaTokenStatus)
        ?? throw new HttpRequestException("The server answered without a body.");

    public async Task<(OplaToken? Token, ApiError? Error)> CreateAsync()
    {
        try
        {
            using var response = await http.SendWithTokenAsync(HttpMethod.Post, Url);
            return response.IsSuccessStatusCode
                ? (await response.Content.ReadFromJsonAsync(ApiJsonContext.Default.OplaToken), null)
                : (null, await ApiError.FromAsync(response));
        }
        catch (Exception ex) when (ApiError.IsConnectionError(ex))
        {
            return (null, ApiError.NoConnection);
        }
    }

    // Null when it worked
    public async Task<ApiError?> DeleteAsync()
    {
        try
        {
            using var response = await http.SendWithTokenAsync(HttpMethod.Delete, Url);
            return response.IsSuccessStatusCode ? null : await ApiError.FromAsync(response);
        }
        catch (Exception ex) when (ApiError.IsConnectionError(ex))
        {
            return ApiError.NoConnection;
        }
    }
}
