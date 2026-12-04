// Persists completed fights in play order, even when the player immediately casts again.
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ByteBait.Client.Casts;

internal sealed record SaveCatchRequest(int CastId, string Result);
internal sealed record CatchProgress(int LevelId, int LaneId, int LaneNumber, int LevelNumber,
    int RequiredFish, [property: JsonRequired] int CaughtFish, [property: JsonRequired] bool Completed);
// Only a matching receipt supplies progress. A POST may have committed before its deadline expired.
internal readonly record struct CatchSaveResult(CatchProgress? Progress, bool TimedOutAfterPost = false);
internal sealed record CatchReceipt(int Id, int CastId, string Result, DateTimeOffset ResolvedAt, CatchProgress? Progress)
{
    public CatchProgress? ForFight(SaveCatchRequest request, int levelId) =>
        Id > 0 && ResolvedAt != default && CastId == request.CastId && Result == request.Result
        && Progress is { LaneId: > 0, LaneNumber: > 0, LevelNumber: > 0, RequiredFish: > 0, CaughtFish: >= 0 }
        && Progress.LevelId == levelId && Progress.Completed == (Progress.CaughtFish >= Progress.RequiredFish)
            ? Progress : null;
}

internal sealed class CatchClient(HttpClient http)
{
    private Task lastSave = Task.CompletedTask;

    // Only network writes wait their turn. The meter, USB reader and UI remain interactive.
    public Task<CatchSaveResult> SaveAsync(SaveCatchRequest request, int levelId)
    {
        var save = SaveAfterAsync(lastSave, request, levelId);
        lastSave = save;
        return save;
    }

    private async Task<CatchSaveResult> SaveAfterAsync(Task previous, SaveCatchRequest request, int levelId)
    {
        await previous;
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var postStarted = false;
        try
        {
            var token = await http.GetFromJsonAsync("api/account/antiforgery", CastJsonContext.Default.AntiforgeryToken, timeout.Token);
            if (string.IsNullOrWhiteSpace(token?.Token)) return default;

            using var post = new HttpRequestMessage(HttpMethod.Post, "api/catches");
            post.Headers.Add("X-XSRF-TOKEN", token.Token);
            post.Content = JsonContent.Create(request, CastJsonContext.Default.SaveCatchRequest);
            timeout.Token.ThrowIfCancellationRequested();
            postStarted = true;
            using var response = await http.SendAsync(post, timeout.Token);
            if (response.StatusCode != HttpStatusCode.Created) return default;
            var receipt = await response.Content.ReadFromJsonAsync(CastJsonContext.Default.CatchReceipt, timeout.Token);
            return new(receipt?.ForFight(request, levelId));
        }
        catch (OperationCanceledException) when (postStarted && timeout.IsCancellationRequested)
        {
            return new(null, TimedOutAfterPost: true);
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException or OperationCanceledException
            or JsonException or FormatException or InvalidOperationException or NotSupportedException)
        {
            // A lost or unreadable reply can follow a committed insert. Let the next fight save without replaying this one.
            return default;
        }
    }
}
