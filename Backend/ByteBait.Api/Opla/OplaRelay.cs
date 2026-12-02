using System.Collections.Concurrent;
using System.Net.WebSockets;
using System.Text;

namespace ByteBait.Api.Opla;

// Sends protocol lines between a player's Oplà on WiFi and the same player's browser (S3.9, docs/protocol.md).
// Both keep a WebSocket open to the server, and each line from one side is sent to the other side unchanged.
// The server never reads the game's messages. It only checks that a line looks like a protocol line.
//
// - One Oplà and one browser per player. A new connection replaces the old one (a reconnect, or a second tab).
// - The browser gets LINK:UP when the player's Oplà is connected and LINK:DOWN when it isn't, also right away
//   when the browser connects. These two lines come from the server, not from the Oplà.
// - A line to a side that isn't connected is dropped. Over USB a line to an unplugged Oplà is lost too.
// - Lines that don't follow the protocol format (printable ASCII, at most 32 characters) are dropped.
//
// The connections live in this process's memory, so the API must run as one instance (it does on Dokploy).
// Registered as a singleton.
public sealed class OplaRelay(ILogger<OplaRelay> logger)
{
    public const string LinkUp = "LINK:UP";
    public const string LinkDown = "LINK:DOWN";

    public const int MaxLineLength = 32;

    // A frame bigger than this is closed: a line is 32 characters plus \r\n, so 64 is plenty
    public const int MaxFrameBytes = 64;

    // Far more than the protocol allows (the Oplà sends at most a few lines per second)
    public const int MaxLinesPerSecond = 50;

    // A browser or Oplà that doesn't take a line within this time is treated as gone
    public static readonly TimeSpan SendTimeout = TimeSpan.FromSeconds(5);

    private enum Side
    {
        Opla,
        Browser,
    }

    private sealed class Session
    {
        public readonly Lock Gate = new();
        public Peer? Opla;
        public Peer? Browser;
    }

    private readonly ConcurrentDictionary<Guid, Session> _sessions = new();

    public bool IsOplaConnected(Guid playerId) =>
        _sessions.TryGetValue(playerId, out var session) && Volatile.Read(ref session.Opla) is not null;

    // Runs until the Oplà disconnects, is replaced or the request is aborted
    public Task RunOplaAsync(Guid playerId, WebSocket socket, CancellationToken cancellationToken) =>
        RunAsync(playerId, Side.Opla, socket, cancellationToken);

    // Runs until the browser disconnects, is replaced or the request is aborted
    public Task RunBrowserAsync(Guid playerId, WebSocket socket, CancellationToken cancellationToken) =>
        RunAsync(playerId, Side.Browser, socket, cancellationToken);

    // When the player makes a new token or removes it: the Oplà with the old token must not stay connected
    public async Task DisconnectOplaAsync(Guid playerId)
    {
        if (!_sessions.TryGetValue(playerId, out var session))
        {
            return;
        }

        Peer? opla;
        lock (session.Gate)
        {
            opla = session.Opla;
        }

        if (opla is not null)
        {
            await opla.CloseAsync(WebSocketCloseStatus.PolicyViolation, "The token was changed");
        }
    }

    // Protocol format: 1-32 printable ASCII characters (docs/protocol.md section 1)
    public static bool IsProtocolLine(string line) =>
        line.Length is > 0 and <= MaxLineLength && line.All(c => c is >= ' ' and <= '~');

    private async Task RunAsync(Guid playerId, Side side, WebSocket socket, CancellationToken cancellationToken)
    {
        using var peer = new Peer(socket, cancellationToken);
        var session = _sessions.GetOrAdd(playerId, _ => new Session());

        Peer? replaced;
        Peer? browserToTell;
        lock (session.Gate)
        {
            replaced = side == Side.Opla ? session.Opla : session.Browser;
            if (side == Side.Opla)
            {
                session.Opla = peer;
            }
            else
            {
                session.Browser = peer;
            }

            browserToTell = session.Browser;
        }

        if (replaced is not null)
        {
            await replaced.CloseAsync(WebSocketCloseStatus.PolicyViolation, "Replaced by a new connection");
        }

        logger.LogInformation("{Side} connected for player {PlayerId}", side, playerId);

        // A new browser hears whether the Oplà is there. A new Oplà tells the browser it is.
        await SendAsync(browserToTell, IsOplaConnected(playerId) ? LinkUp : LinkDown);

        try
        {
            await ReceiveLoopAsync(playerId, side, peer);
        }
        finally
        {
            Peer? browserAfter = null;
            lock (session.Gate)
            {
                if (side == Side.Opla && session.Opla == peer)
                {
                    session.Opla = null;
                    browserAfter = session.Browser;
                }
                else if (side == Side.Browser && session.Browser == peer)
                {
                    session.Browser = null;
                }

                if (session.Opla is null && session.Browser is null)
                {
                    _sessions.TryRemove(new KeyValuePair<Guid, Session>(playerId, session));
                }
            }

            await SendAsync(browserAfter, LinkDown);
            await peer.CloseAsync(WebSocketCloseStatus.NormalClosure, "Bye");
            logger.LogInformation("{Side} disconnected for player {PlayerId}", side, playerId);
        }
    }

    private async Task ReceiveLoopAsync(Guid playerId, Side side, Peer peer)
    {
        var buffer = new byte[MaxFrameBytes + 1];
        var secondStart = DateTime.UtcNow;
        var linesThisSecond = 0;

        while (true)
        {
            var line = await peer.ReceiveLineAsync(buffer);
            if (line is null)
            {
                return;   // closed, replaced or broken
            }

            var now = DateTime.UtcNow;
            if (now - secondStart >= TimeSpan.FromSeconds(1))
            {
                secondStart = now;
                linesThisSecond = 0;
            }

            if (++linesThisSecond > MaxLinesPerSecond)
            {
                logger.LogWarning("{Side} for player {PlayerId} sent too many lines, closing", side, playerId);
                await peer.CloseAsync(WebSocketCloseStatus.PolicyViolation, "Too many lines");
                return;
            }

            if (!IsProtocolLine(line))
            {
                logger.LogDebug("Dropped a line from the {Side} for player {PlayerId} that isn't a protocol line", side, playerId);
                continue;
            }

            if (!_sessions.TryGetValue(playerId, out var session))
            {
                continue;
            }

            Peer? target;
            lock (session.Gate)
            {
                target = side == Side.Opla ? session.Browser : session.Opla;
            }

            await SendAsync(target, line);
        }
    }

    private static Task SendAsync(Peer? peer, string line) => peer?.SendLineAsync(line) ?? Task.CompletedTask;

    // One WebSocket. Sends are queued with a lock, since a WebSocket allows only one send at a time,
    // and both the other side's loop and the relay itself (LINK lines) send to it.
    private sealed class Peer(WebSocket socket, CancellationToken requestAborted) : IDisposable
    {
        private readonly SemaphoreSlim _sendLock = new(1, 1);
        private readonly CancellationTokenSource _stop = CancellationTokenSource.CreateLinkedTokenSource(requestAborted);

        // A whole text message, without \r\n. Null when the socket is closed, replaced or sends something else.
        public async Task<string?> ReceiveLineAsync(byte[] buffer)
        {
            var length = 0;
            try
            {
                while (true)
                {
                    if (length >= buffer.Length)
                    {
                        await CloseAsync(WebSocketCloseStatus.MessageTooBig, "A line is at most 32 characters");
                        return null;
                    }

                    var result = await socket.ReceiveAsync(buffer.AsMemory(length), _stop.Token);
                    if (result.MessageType == WebSocketMessageType.Close)
                    {
                        return null;
                    }

                    if (result.MessageType != WebSocketMessageType.Text)
                    {
                        await CloseAsync(WebSocketCloseStatus.InvalidMessageType, "Send text lines");
                        return null;
                    }

                    length += result.Count;
                    if (result.EndOfMessage)
                    {
                        return Encoding.ASCII.GetString(buffer, 0, length).TrimEnd('\r', '\n');
                    }
                }
            }
            catch (Exception ex) when (ex is OperationCanceledException or WebSocketException)
            {
                return null;
            }
        }

        public async Task SendLineAsync(string line)
        {
            var bytes = Encoding.ASCII.GetBytes(line);
            try
            {
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
                timeout.CancelAfter(SendTimeout);
                await _sendLock.WaitAsync(timeout.Token);
                try
                {
                    if (socket.State == WebSocketState.Open)
                    {
                        await socket.SendAsync(bytes, WebSocketMessageType.Text, endOfMessage: true, timeout.Token);
                    }
                }
                finally
                {
                    _sendLock.Release();
                }
            }
            catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or ObjectDisposedException)
            {
                // The receiver is gone or too slow. Its own loop notices and cleans up.
                Stop();
            }
        }

        // Stops the receive loop and sends a close frame if the socket is still open
        public async Task CloseAsync(WebSocketCloseStatus status, string reason)
        {
            try
            {
                if (socket.State is WebSocketState.Open or WebSocketState.CloseReceived)
                {
                    using var timeout = new CancellationTokenSource(SendTimeout);
                    await _sendLock.WaitAsync(timeout.Token);
                    try
                    {
                        await socket.CloseOutputAsync(status, reason, timeout.Token);
                    }
                    finally
                    {
                        _sendLock.Release();
                    }
                }
            }
            catch (Exception ex) when (ex is OperationCanceledException or WebSocketException or ObjectDisposedException)
            {
                // Already gone
            }
            finally
            {
                Stop();
            }
        }

        private void Stop()
        {
            try
            {
                _stop.Cancel();
            }
            catch (ObjectDisposedException)
            {
                // The loop has already finished
            }
        }

        public void Dispose()
        {
            _stop.Dispose();
            _sendLock.Dispose();
        }
    }
}
