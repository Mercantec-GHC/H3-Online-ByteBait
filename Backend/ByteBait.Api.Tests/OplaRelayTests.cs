using System.Net.WebSockets;
using ByteBait.Api.Opla;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging.Abstractions;

namespace ByteBait.Api.Tests;

// OplaRelay with WebSockets in memory (S3.9). No server or database, so these run everywhere.
public class OplaRelayTests
{
    private readonly OplaRelay _relay = new(NullLogger<OplaRelay>.Instance);
    private readonly Guid _player = Guid.NewGuid();

    private WebSocket ConnectOpla(Guid? player = null)
    {
        var (server, client) = WebSocketPair.Create();
        _ = _relay.RunOplaAsync(player ?? _player, server, CancellationToken.None);
        return client;
    }

    private WebSocket ConnectBrowser(Guid? player = null)
    {
        var (server, client) = WebSocketPair.Create();
        _ = _relay.RunBrowserAsync(player ?? _player, server, CancellationToken.None);
        return client;
    }

    [Fact]
    public async Task Browser_hears_whether_the_opla_is_connected()
    {
        var browser = ConnectBrowser();
        Assert.Equal(OplaRelay.LinkDown, await browser.ReceiveLineAsync());

        var opla = ConnectOpla();
        Assert.Equal(OplaRelay.LinkUp, await browser.ReceiveLineAsync());
        Assert.True(_relay.IsOplaConnected(_player));

        await opla.CloseAsync(WebSocketCloseStatus.NormalClosure, "bye", CancellationToken.None);
        Assert.Equal(OplaRelay.LinkDown, await browser.ReceiveLineAsync());
        Assert.False(_relay.IsOplaConnected(_player));
    }

    [Fact]
    public async Task Browser_connecting_after_the_opla_gets_link_up()
    {
        ConnectOpla();
        var browser = ConnectBrowser();

        Assert.Equal(OplaRelay.LinkUp, await browser.ReceiveLineAsync());
    }

    [Fact]
    public async Task Lines_are_sent_both_ways_unchanged()
    {
        var browser = ConnectBrowser();
        await browser.ReceiveLineAsync();   // LINK:DOWN
        var opla = ConnectOpla();
        await browser.ReceiveLineAsync();   // LINK:UP

        await opla.SendLineAsync("THROW:72");
        Assert.Equal("THROW:72", await browser.ReceiveLineAsync());

        await browser.SendLineAsync("LED:BLUE");
        Assert.Equal("LED:BLUE", await opla.ReceiveLineAsync());

        // A trailing \r\n from the Oplà's println is removed
        await opla.SendLineAsync("PONG:3\r\n");
        Assert.Equal("PONG:3", await browser.ReceiveLineAsync());
    }

    [Fact]
    public async Task Lines_that_break_the_protocol_format_are_dropped()
    {
        var browser = ConnectBrowser();
        await browser.ReceiveLineAsync();
        var opla = ConnectOpla();
        await browser.ReceiveLineAsync();

        await opla.SendLineAsync(new string('A', 33));     // over 32 characters
        await opla.SendLineAsync("HOOK\u0001");             // a control character
        await opla.SendLineAsync("");                       // empty
        await opla.SendLineAsync("HOOK");

        Assert.Equal("HOOK", await browser.ReceiveLineAsync());
    }

    [Fact]
    public async Task A_frame_over_64_bytes_closes_the_connection()
    {
        var opla = ConnectOpla();

        await opla.SendLineAsync(new string('A', 100));

        Assert.Null(await opla.ReceiveLineAsync());
        Assert.Equal(WebSocketCloseStatus.MessageTooBig, opla.CloseStatus);
    }

    [Fact]
    public async Task Another_players_browser_gets_nothing()
    {
        var otherPlayer = Guid.NewGuid();
        var other = ConnectBrowser(otherPlayer);
        Assert.Equal(OplaRelay.LinkDown, await other.ReceiveLineAsync());

        var mine = ConnectBrowser();
        await mine.ReceiveLineAsync();
        var opla = ConnectOpla();
        await mine.ReceiveLineAsync();
        await opla.SendLineAsync("HOOK");
        Assert.Equal("HOOK", await mine.ReceiveLineAsync());

        Assert.True(await other.ReceivesNothingAsync(TimeSpan.FromMilliseconds(300)));
    }

    [Fact]
    public async Task A_line_to_an_opla_that_isnt_there_is_dropped()
    {
        var browser = ConnectBrowser();
        await browser.ReceiveLineAsync();

        await browser.SendLineAsync("LED:RED");
        // The relay reads the line on its own task, so give it time to drop it before the Oplà connects
        await Task.Delay(200);
        var opla = ConnectOpla();
        Assert.Equal(OplaRelay.LinkUp, await browser.ReceiveLineAsync());

        Assert.True(await opla.ReceivesNothingAsync(TimeSpan.FromMilliseconds(300)));
    }

    [Fact]
    public async Task A_new_opla_replaces_the_old_one()
    {
        var browser = ConnectBrowser();
        await browser.ReceiveLineAsync();
        var first = ConnectOpla();
        await browser.ReceiveLineAsync();

        var second = ConnectOpla();

        Assert.Null(await first.ReceiveLineAsync());
        Assert.Equal(WebSocketCloseStatus.PolicyViolation, first.CloseStatus);
        Assert.Equal(OplaRelay.LinkUp, await browser.ReceiveLineAsync());

        // The new one is the one in use, and the browser didn't get LINK:DOWN when the old one left
        await second.SendLineAsync("HOOK");
        Assert.Equal("HOOK", await browser.ReceiveLineAsync());
        Assert.True(_relay.IsOplaConnected(_player));
    }

    [Fact]
    public async Task A_new_browser_tab_replaces_the_old_one()
    {
        var first = ConnectBrowser();
        await first.ReceiveLineAsync();
        var opla = ConnectOpla();
        await first.ReceiveLineAsync();

        var second = ConnectBrowser();
        Assert.Equal(OplaRelay.LinkUp, await second.ReceiveLineAsync());

        Assert.Null(await first.ReceiveLineAsync());
        await opla.SendLineAsync("HOOK");
        Assert.Equal("HOOK", await second.ReceiveLineAsync());
    }

    [Fact]
    public async Task Disconnecting_the_opla_closes_it_and_tells_the_browser()
    {
        var browser = ConnectBrowser();
        await browser.ReceiveLineAsync();
        var opla = ConnectOpla();
        await browser.ReceiveLineAsync();

        await _relay.DisconnectOplaAsync(_player);

        Assert.Null(await opla.ReceiveLineAsync());
        Assert.Equal(OplaRelay.LinkDown, await browser.ReceiveLineAsync());
        Assert.False(_relay.IsOplaConnected(_player));
    }

    [Fact]
    public async Task Too_many_lines_closes_the_connection()
    {
        var opla = ConnectOpla();

        for (var i = 0; i <= OplaRelay.MaxLinesPerSecond; i++)
        {
            await opla.SendLineAsync("HOLD:1");
        }

        Assert.Null(await opla.ReceiveLineAsync());
        Assert.Equal(WebSocketCloseStatus.PolicyViolation, opla.CloseStatus);
    }

    [Theory]
    [InlineData("HOOK", true)]
    [InlineData("CALMOVE:-1200,350,-40,980", true)]
    [InlineData("12345678901234567890123456789012", true)]
    [InlineData("123456789012345678901234567890123", false)]
    [InlineData("", false)]
    [InlineData("HØØK", false)]
    [InlineData("HOOK\t", false)]
    public void Protocol_lines_are_printable_ascii_up_to_32_characters(string line, bool valid)
    {
        Assert.Equal(valid, OplaRelay.IsProtocolLine(line));
    }

    [Fact]
    public void Tokens_are_32_url_safe_characters_and_only_the_hash_is_kept()
    {
        var token = OplaTokens.Create();

        Assert.True(OplaTokens.LooksValid(token));
        Assert.NotEqual(token, OplaTokens.Create());
        Assert.Equal(64, OplaTokens.Hash(token).Length);
        Assert.Equal(OplaTokens.Hash(token), OplaTokens.Hash(token));
        Assert.DoesNotContain(token, OplaTokens.Hash(token));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("too-short")]
    [InlineData("0123456789abcdefghijklmnopqrstu!")]   // 32 characters, but ! is not base64url
    public void Junk_tokens_are_turned_down_before_the_database(string? token)
    {
        Assert.False(OplaTokens.LooksValid(token));
    }

    [Theory]
    [InlineData("https://bytebait.example", "bytebait.example", true)]
    [InlineData("https://localhost:5001", "localhost:5001", true)]
    [InlineData("https://evil.example", "bytebait.example", false)]
    [InlineData("", "bytebait.example", false)]
    [InlineData("null", "bytebait.example", false)]
    public void Only_pages_from_the_same_site_can_open_the_browser_socket(string origin, string host, bool allowed)
    {
        var context = new DefaultHttpContext();
        context.Request.Host = new HostString(host);
        if (origin.Length > 0)
        {
            context.Request.Headers.Origin = origin;
        }

        Assert.Equal(allowed, OplaSockets.IsSameOrigin(context.Request));
    }
}
