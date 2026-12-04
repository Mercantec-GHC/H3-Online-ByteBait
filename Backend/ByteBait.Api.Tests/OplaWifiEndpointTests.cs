using System.Net;
using System.Net.Http.Json;
using System.Net.WebSockets;
using System.Text.Json;
using ByteBait.Api.Opla;
using ByteBait.Api.Players;
using ByteBait.Data;
using Microsoft.AspNetCore.Mvc.Testing.Handlers;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ByteBait.Api.Tests;

// The Oplà token (/api/account/opla-token) and the two WebSockets for WiFi (S3.9) through the real server.
// The relay's own rules are tested in OplaRelayTests. Tests with a player need the database.
public sealed class OplaWifiEndpointTests : IClassFixture<ApiFactory>, IAsyncLifetime
{
    private static readonly Uri Server = new("https://localhost");

    private readonly ApiFactory _factory;
    private TestPlayer _player = null!;

    public OplaWifiEndpointTests(ApiFactory factory)
    {
        _factory = factory;

        if (ApiFactory.HasDatabase)
        {
            using var scope = factory.Services.CreateScope();
            scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>().Database.Migrate();
        }
    }

    public async Task InitializeAsync()
    {
        if (ApiFactory.HasDatabase)
        {
            _player = await TestPlayer.RegisterAsync(_factory);
        }
    }

    public async Task DisposeAsync()
    {
        if (_player is not null)
        {
            await _player.DisposeAsync();
        }
    }

    // ---------- Token ----------

    [PostgresFact]
    public async Task New_player_has_no_token()
    {
        var status = await _player.Client.GetFromJsonAsync<JsonElement>("/api/account/opla-token");

        Assert.False(status.GetProperty("hasToken").GetBoolean());
        Assert.Equal(JsonValueKind.Null, status.GetProperty("createdAt").ValueKind);
        Assert.False(status.GetProperty("connected").GetBoolean());
    }

    [PostgresFact]
    public async Task Making_a_token_shows_it_once_and_saves_only_its_hash()
    {
        var response = await _player.Client.PostAsync("/api/account/opla-token", null);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var token = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;
        Assert.True(OplaTokens.LooksValid(token));

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>();
        var saved = await db.Players.AsNoTracking().SingleAsync(p => p.Id == _player.Id);
        Assert.Equal(OplaTokens.Hash(token), saved.OplaTokenHash);
        Assert.NotNull(saved.OplaTokenCreatedAt);

        var status = await _player.Client.GetFromJsonAsync<JsonElement>("/api/account/opla-token");
        Assert.True(status.GetProperty("hasToken").GetBoolean());
        Assert.False(status.TryGetProperty("token", out _));
    }

    [PostgresFact]
    public async Task Removing_the_token_stops_the_opla_from_connecting()
    {
        var token = await CreateTokenAsync();

        var response = await _player.Client.DeleteAsync("/api/account/opla-token");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var error = await Assert.ThrowsAnyAsync<Exception>(() => ConnectOplaAsync(token));
        Assert.Contains("401", error.Message);
    }

    [PostgresFact]
    public async Task Making_a_token_without_antiforgery_token_returns_400()
    {
        _player.Client.DefaultRequestHeaders.Remove(PlayerAccountExtensions.AntiforgeryHeaderName);

        var response = await _player.Client.PostAsync("/api/account/opla-token", null);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Token_requires_login()
    {
        var client = await TestPlayer.CreateClientWithTokenAsync(_factory);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/account/opla-token")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync("/api/account/opla-token", null)).StatusCode);
    }

    // ---------- The Oplà's WebSocket ----------

    [PostgresFact]
    public async Task Opla_and_browser_talk_through_the_server()
    {
        var token = await CreateTokenAsync();
        using var browser = await ConnectBrowserAsync();
        Assert.Equal(OplaRelay.LinkDown, await browser.ReceiveLineAsync());

        using var opla = await ConnectOplaAsync(token);
        Assert.Equal(OplaRelay.LinkUp, await browser.ReceiveLineAsync());

        await opla.SendLineAsync("HELLO:WIFI:1");
        Assert.Equal("HELLO:WIFI:1", await browser.ReceiveLineAsync());
        await browser.SendLineAsync("PING:1");
        Assert.Equal("PING:1", await opla.ReceiveLineAsync());

        var status = await _player.Client.GetFromJsonAsync<JsonElement>("/api/account/opla-token");
        Assert.True(status.GetProperty("connected").GetBoolean());
    }

    [PostgresFact]
    public async Task Opla_can_send_its_token_as_the_first_line()
    {
        var token = await CreateTokenAsync();
        using var browser = await ConnectBrowserAsync();
        await browser.ReceiveLineAsync();   // LINK:DOWN

        using var opla = await ConnectOplaWithHeaderAsync(null);
        await opla.SendLineAsync($"{OplaSockets.AuthPrefix}{token}");

        Assert.Equal(OplaRelay.LinkUp, await browser.ReceiveLineAsync());
    }

    [PostgresFact]
    public async Task A_wrong_first_line_closes_the_opla()
    {
        using var opla = await ConnectOplaWithHeaderAsync(null);

        await opla.SendLineAsync($"{OplaSockets.AuthPrefix}{OplaTokens.Create()}");

        Assert.Null(await opla.ReceiveLineAsync());
        Assert.Equal(WebSocketCloseStatus.PolicyViolation, opla.CloseStatus);
    }

    [PostgresFact]
    public async Task A_new_token_disconnects_the_opla_with_the_old_one()
    {
        var token = await CreateTokenAsync();
        using var opla = await ConnectOplaAsync(token);

        await CreateTokenAsync();

        Assert.Null(await opla.ReceiveLineAsync());
        Assert.Equal(WebSocketCloseStatus.PolicyViolation, opla.CloseStatus);
    }

    [Fact]
    public async Task Opla_with_an_unknown_token_gets_401()
    {
        var error = await Assert.ThrowsAnyAsync<Exception>(() => ConnectOplaAsync("not-a-token"));

        Assert.Contains("401", error.Message);
    }

    [Fact]
    public async Task A_normal_request_to_the_sockets_gets_400()
    {
        var client = TestPlayer.CreateClient(_factory);

        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync(OplaSockets.OplaPath)).StatusCode);
    }

    // ---------- The browser's WebSocket ----------

    [Fact]
    public async Task Browser_socket_requires_login()
    {
        var error = await Assert.ThrowsAnyAsync<Exception>(() => ConnectBrowserWithCookieAsync(cookie: null));

        Assert.Contains("401", error.Message);
    }

    [PostgresFact]
    public async Task Browser_socket_from_another_site_gets_403()
    {
        var error = await Assert.ThrowsAnyAsync<Exception>(() => ConnectBrowserAsync(origin: "https://evil.example"));

        Assert.Contains("403", error.Message);
    }

    // ---------- Helpers ----------

    private async Task<string> CreateTokenAsync()
    {
        var response = await _player.Client.PostAsync("/api/account/opla-token", null);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString()!;
    }

    private Task<WebSocket> ConnectOplaAsync(string? token) =>
        ConnectOplaWithHeaderAsync(token is null ? null : $"Bearer {token}");

    private Task<WebSocket> ConnectOplaWithHeaderAsync(string? authorization)
    {
        var client = _factory.Server.CreateWebSocketClient();
        if (authorization is not null)
        {
            client.ConfigureRequest = request => request.Headers.Authorization = authorization;
        }

        return client.ConnectAsync(new Uri(Server, OplaSockets.OplaPath), CancellationToken.None);
    }

    // The login cookie goes in a header, since the WebSocket client doesn't share the player's HttpClient cookies
    private async Task<WebSocket> ConnectBrowserAsync(string origin = "https://localhost")
    {
        return await ConnectBrowserWithCookieAsync(await LoginCookieAsync(), origin);
    }

    private Task<WebSocket> ConnectBrowserWithCookieAsync(string? cookie, string origin = "https://localhost")
    {
        var client = _factory.Server.CreateWebSocketClient();
        client.ConfigureRequest = request =>
        {
            request.Headers.Origin = origin;
            if (cookie is not null)
            {
                request.Headers.Cookie = cookie;
            }
        };

        return client.ConnectAsync(new Uri(Server, OplaSockets.BrowserPath), CancellationToken.None);
    }

    // Logs the test player in once more with a client whose cookies can be read
    private async Task<string> LoginCookieAsync()
    {
        var cookies = new CookieContainer();
        using var client = _factory.CreateDefaultClient(Server, new CookieContainerHandler(cookies));
        await TestPlayer.RefreshAntiforgeryTokenAsync(client);

        var login = await client.PostAsJsonAsync("/api/account/login",
            new { userName = _player.UserName, password = TestPlayer.Password });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);

        return cookies.GetCookieHeader(Server);
    }
}
