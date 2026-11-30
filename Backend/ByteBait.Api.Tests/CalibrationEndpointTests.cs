using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Api.Players;
using ByteBait.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ByteBait.Api.Tests;

// GET and PUT /api/account/calibration (S3.17). Every test runs as its own logged-in player.
public sealed class CalibrationEndpointTests : IClassFixture<ApiFactory>, IAsyncLifetime
{
    private const string Url = "/api/account/calibration";

    private readonly ApiFactory _factory;

    private TestPlayer _player = null!;
    private HttpClient _client = null!;

    public CalibrationEndpointTests(ApiFactory factory)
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
            _client = _player.Client;
        }
    }

    public async Task DisposeAsync()
    {
        if (_player is not null)
        {
            await _player.DisposeAsync();
        }
    }

    private static object Calibration(string grip = "horizontal", double hookG = 1.2, double yankG = 2.5) => new
    {
        grip,
        restX = 0.02,
        restY = -0.01,
        restZ = 0.99,
        rightX = 0.6,
        rightY = -0.8,
        rightZ = 0.0,
        hookG,
        yankG,
        rightG = 0.8,
        leftG = 0.7,
        sideUpG = 0.3,
    };

    [PostgresFact]
    public async Task Calibration_needs_login()
    {
        var client = await TestPlayer.CreateClientWithTokenAsync(_factory);

        var get = await client.GetAsync(Url);
        var put = await client.PutAsJsonAsync(Url, Calibration());

        Assert.Equal(HttpStatusCode.Unauthorized, get.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, put.StatusCode);
    }

    [PostgresFact]
    public async Task A_new_player_has_no_calibration()
    {
        var response = await _client.GetAsync(Url);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Not calibrated", body.GetProperty("title").GetString());
    }

    [PostgresFact]
    public async Task Saved_calibration_is_returned_on_the_account()
    {
        var put = await _client.PutAsJsonAsync(Url, Calibration());
        var get = await _client.GetFromJsonAsync<JsonElement>(Url);

        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        Assert.Equal("horizontal", get.GetProperty("grip").GetString());
        Assert.Equal(0.99, get.GetProperty("restZ").GetDouble(), 3);
        Assert.Equal(1.2, get.GetProperty("hookG").GetDouble(), 3);
        Assert.Equal(2.5, get.GetProperty("yankG").GetDouble(), 3);
        Assert.Equal(0.8, get.GetProperty("rightG").GetDouble(), 3);
        Assert.Equal(0.7, get.GetProperty("leftG").GetDouble(), 3);
        Assert.Equal(0.3, get.GetProperty("sideUpG").GetDouble(), 3);
        Assert.Equal(0.6, get.GetProperty("rightX").GetDouble(), 3);
        Assert.Equal(-0.8, get.GetProperty("rightY").GetDouble(), 3);
        Assert.True(get.TryGetProperty("calibratedAt", out _));
    }

    [PostgresFact]
    public async Task Calibrating_again_replaces_the_old_calibration()
    {
        await _client.PutAsJsonAsync(Url, Calibration());
        var put = await _client.PutAsJsonAsync(Url, Calibration(grip: "vertical", hookG: 0.9, yankG: 3.1));
        var get = await _client.GetFromJsonAsync<JsonElement>(Url);

        Assert.Equal(HttpStatusCode.OK, put.StatusCode);
        Assert.Equal("vertical", get.GetProperty("grip").GetString());
        Assert.Equal(0.9, get.GetProperty("hookG").GetDouble(), 3);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>();
        Assert.Equal(1, await db.PlayerCalibrations.CountAsync(c => c.PlayerId == _player.Id));
    }

    [PostgresFact]
    public async Task Players_only_see_their_own_calibration()
    {
        await _client.PutAsJsonAsync(Url, Calibration());
        await using var other = await TestPlayer.RegisterAsync(_factory);

        var response = await other.Client.GetAsync(Url);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [PostgresFact]
    public async Task A_yank_limit_at_or_below_the_hook_limit_returns_400()
    {
        var response = await _client.PutAsJsonAsync(Url, Calibration(hookG: 2.0, yankG: 2.0));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(body.GetProperty("errors").TryGetProperty("yankG", out _));
    }

    [PostgresFact]
    public async Task A_right_direction_that_is_not_length_1_returns_400()
    {
        var body = JsonSerializer.SerializeToNode(Calibration())!.AsObject();
        body["rightX"] = 0.1;
        body["rightY"] = 0.1;

        var response = await _client.PutAsJsonAsync(Url, body);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(problem.GetProperty("errors").TryGetProperty("rightX", out _));
    }

    [PostgresTheory]
    [InlineData("grip", "sideways")]
    [InlineData("rightZ", 2)]
    [InlineData("sideUpG", 17)]
    [InlineData("hookG", 0)]
    [InlineData("rightG", -1)]
    [InlineData("leftG", 20)]
    [InlineData("restX", 3)]
    public async Task Invalid_values_return_400_on_the_field(string field, object value)
    {
        var body = JsonSerializer.SerializeToNode(Calibration())!.AsObject();
        body[field] = JsonSerializer.SerializeToNode(value);

        var response = await _client.PutAsJsonAsync(Url, body);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(problem.GetProperty("errors").TryGetProperty(field, out _));
    }

    [PostgresFact]
    public async Task Saving_without_antiforgery_token_returns_400()
    {
        _client.DefaultRequestHeaders.Remove(PlayerAccountExtensions.AntiforgeryHeaderName);

        var response = await _client.PutAsJsonAsync(Url, Calibration());

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}
