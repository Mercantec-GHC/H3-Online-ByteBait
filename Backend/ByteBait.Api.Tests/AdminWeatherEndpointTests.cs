using System.Net;
using ByteBait.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace ByteBait.Api.Tests;

// /api/admin/weather: who may use it. The tests run as "Testing", which is neither Staging nor Development,
// so even the admin gets 404, the same as on Main-ByteBait. The override itself is tested in WeatherOverrideTests.
public sealed class AdminWeatherEndpointTests : IClassFixture<ApiFactory>
{
    private const string Url = "/api/admin/weather";

    private readonly ApiFactory _factory;

    public AdminWeatherEndpointTests(ApiFactory factory)
    {
        _factory = factory;

        if (ApiFactory.HasDatabase)
        {
            using var scope = factory.Services.CreateScope();
            scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>().Database.Migrate();
        }
    }

    [Fact]
    public async Task Weather_override_requires_login()
    {
        var client = await TestPlayer.CreateClientWithTokenAsync(_factory);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Url)).StatusCode);
    }

    [PostgresFact]
    public async Task Weather_override_returns_403_without_the_admin_role()
    {
        await using var player = await TestPlayer.RegisterAsync(_factory);

        Assert.Equal(HttpStatusCode.Forbidden, (await player.Client.GetAsync(Url)).StatusCode);
    }

    [PostgresFact]
    public async Task Weather_override_is_not_found_outside_Test_ByteBait()
    {
        await using var admin = await TestPlayer.RegisterAdminAsync(_factory);

        Assert.Equal(HttpStatusCode.NotFound, (await admin.Client.GetAsync(Url)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.Client.DeleteAsync($"{Url}/1")).StatusCode);
    }
}
