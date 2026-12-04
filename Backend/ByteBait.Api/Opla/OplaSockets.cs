using System.Net.WebSockets;
using System.Text;
using ByteBait.Api.Players;
using ByteBait.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;

namespace ByteBait.Api.Opla;

// The two WebSockets for playing over WiFi (S3.9, docs/api-contract.md "Oplà over WiFi"):
// - GET /api/opla/ws: the Oplà. It proves whose it is with the player's token.
// - GET /api/opla/browser/ws: the game in the browser, logged in with the normal login cookie.
// OplaRelay sends the lines between the two.
public static class OplaSockets
{
    public const string OplaPath = "/api/opla/ws";
    public const string BrowserPath = "/api/opla/browser/ws";

    // The first line the Oplà sends when it can't add an Authorization header: AUTH:<token>
    public const string AuthPrefix = "AUTH:";
    public static readonly TimeSpan AuthTimeout = TimeSpan.FromSeconds(5);

    public static void MapOplaSockets(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet(OplaPath, ConnectOplaAsync);
        endpoints.MapGet(BrowserPath, ConnectBrowserAsync).RequireAuthorization();
    }

    // The token comes in "Authorization: Bearer <token>", or, if the Oplà's library can't send that header,
    // as the first message AUTH:<token> within 5 seconds. Never in the URL, where proxies would log it.
    private static async Task ConnectOplaAsync(HttpContext context, ByteBaitDbContext db, OplaRelay relay)
    {
        if (!context.WebSockets.IsWebSocketRequest)
        {
            await NotAWebSocketAsync(context);
            return;
        }

        var header = context.Request.Headers.Authorization.ToString();
        Guid? playerId = null;
        if (header.Length > 0)
        {
            playerId = header.StartsWith("Bearer ", StringComparison.Ordinal)
                ? await FindPlayerAsync(db, header["Bearer ".Length..], context.RequestAborted)
                : null;

            if (playerId is null)
            {
                await Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Invalid Oplà token",
                    detail: "Make a new token in the game and put it in arduino_secrets.h.").ExecuteAsync(context);
                return;
            }
        }

        using var socket = await context.WebSockets.AcceptWebSocketAsync();

        playerId ??= await ReadAuthLineAsync(socket, db, context.RequestAborted);
        if (playerId is null)
        {
            await TryCloseAsync(socket, WebSocketCloseStatus.PolicyViolation, "Invalid Oplà token");
            return;
        }

        await relay.RunOplaAsync(playerId.Value, socket, context.RequestAborted);
    }

    private static async Task ConnectBrowserAsync(HttpContext context, CurrentPlayer player, OplaRelay relay)
    {
        if (!context.WebSockets.IsWebSocketRequest)
        {
            await NotAWebSocketAsync(context);
            return;
        }

        // A WebSocket isn't covered by CORS or antiforgery, so another site could otherwise open one with
        // the player's cookie. Only pages from this site may connect.
        if (!IsSameOrigin(context.Request))
        {
            await Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Wrong origin",
                detail: "Only the game on this site can connect.").ExecuteAsync(context);
            return;
        }

        using var socket = await context.WebSockets.AcceptWebSocketAsync();
        await relay.RunBrowserAsync(player.Id, socket, context.RequestAborted);
    }

    public static bool IsSameOrigin(HttpRequest request)
    {
        var origin = request.Headers[HeaderNames.Origin].ToString();
        return Uri.TryCreate(origin, UriKind.Absolute, out var uri)
               && string.Equals(uri.Authority, request.Host.Value, StringComparison.OrdinalIgnoreCase);
    }

    private static async Task<Guid?> FindPlayerAsync(ByteBaitDbContext db, string token, CancellationToken cancellationToken)
    {
        if (!OplaTokens.LooksValid(token))
        {
            return null;
        }

        var hash = OplaTokens.Hash(token);
        return await db.Players
            .Where(p => p.OplaTokenHash == hash)
            .Select(p => (Guid?)p.Id)
            .SingleOrDefaultAsync(cancellationToken);
    }

    private static async Task<Guid?> ReadAuthLineAsync(WebSocket socket, ByteBaitDbContext db, CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(AuthTimeout);

        var buffer = new byte[OplaRelay.MaxFrameBytes];
        try
        {
            var result = await socket.ReceiveAsync(buffer, timeout.Token);
            if (result.MessageType != WebSocketMessageType.Text || !result.EndOfMessage)
            {
                return null;
            }

            var line = Encoding.ASCII.GetString(buffer, 0, result.Count).TrimEnd('\r', '\n');
            return line.StartsWith(AuthPrefix, StringComparison.Ordinal)
                ? await FindPlayerAsync(db, line[AuthPrefix.Length..], cancellationToken)
                : null;
        }
        catch (Exception ex) when (ex is OperationCanceledException or WebSocketException)
        {
            return null;
        }
    }

    private static async Task TryCloseAsync(WebSocket socket, WebSocketCloseStatus status, string reason)
    {
        try
        {
            using var timeout = new CancellationTokenSource(OplaRelay.SendTimeout);
            await socket.CloseOutputAsync(status, reason, timeout.Token);
        }
        catch (Exception ex) when (ex is OperationCanceledException or WebSocketException)
        {
            // Already gone
        }
    }

    private static Task NotAWebSocketAsync(HttpContext context) =>
        Results.Problem(statusCode: StatusCodes.Status400BadRequest, title: "Not a WebSocket request",
            detail: "Connect with a WebSocket (wss://).").ExecuteAsync(context);
}
