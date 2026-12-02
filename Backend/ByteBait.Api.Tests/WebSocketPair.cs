using System.IO.Pipelines;
using System.Net.WebSockets;
using System.Text;

namespace ByteBait.Api.Tests;

// Two WebSockets connected to each other in memory: what the server gets and what the Oplà or browser holds.
// Lets OplaRelay be tested without a server or a database.
internal static class WebSocketPair
{
    public static (WebSocket Server, WebSocket Client) Create()
    {
        var toServer = new Pipe();
        var toClient = new Pipe();
        var server = WebSocket.CreateFromStream(
            new DuplexStream(toServer.Reader.AsStream(), toClient.Writer.AsStream()),
            new WebSocketCreationOptions { IsServer = true });
        var client = WebSocket.CreateFromStream(
            new DuplexStream(toClient.Reader.AsStream(), toServer.Writer.AsStream()),
            new WebSocketCreationOptions { IsServer = false });
        return (server, client);
    }

    public static Task SendLineAsync(this WebSocket socket, string line) =>
        socket.SendAsync(Encoding.ASCII.GetBytes(line), WebSocketMessageType.Text, endOfMessage: true, CancellationToken.None);

    // The next text message, or null if the socket was closed. Fails the test if nothing comes within 5 seconds.
    public static async Task<string?> ReceiveLineAsync(this WebSocket socket, TimeSpan? timeout = null)
    {
        using var cancel = new CancellationTokenSource(timeout ?? TimeSpan.FromSeconds(5));
        var buffer = new byte[256];
        var result = await socket.ReceiveAsync(buffer, cancel.Token);
        return result.MessageType == WebSocketMessageType.Close ? null : Encoding.ASCII.GetString(buffer, 0, result.Count);
    }

    // True if nothing arrives within the time. The socket can't be used afterwards (the receive was cancelled).
    public static async Task<bool> ReceivesNothingAsync(this WebSocket socket, TimeSpan within)
    {
        try
        {
            await socket.ReceiveLineAsync(within);
            return false;
        }
        catch (OperationCanceledException)
        {
            return true;
        }
    }

    private sealed class DuplexStream(Stream read, Stream write) : Stream
    {
        public override bool CanRead => true;
        public override bool CanWrite => true;
        public override bool CanSeek => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count) => read.Read(buffer, offset, count);

        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
            read.ReadAsync(buffer, cancellationToken);

        public override void Write(byte[] buffer, int offset, int count) => write.Write(buffer, offset, count);

        public override ValueTask WriteAsync(ReadOnlyMemory<byte> buffer, CancellationToken cancellationToken = default) =>
            write.WriteAsync(buffer, cancellationToken);

        public override void Flush() => write.Flush();

        public override Task FlushAsync(CancellationToken cancellationToken) => write.FlushAsync(cancellationToken);

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                read.Dispose();
                write.Dispose();
            }

            base.Dispose(disposing);
        }
    }
}
