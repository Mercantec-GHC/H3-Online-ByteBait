using System.Net;
using ByteBait.Client.Api;
using ByteBait.Client.Hub;

namespace ByteBait.Api.Tests;

// The hub page's calls when the API answers with an error or not at all (see FakeApi)
public class ClientHubTests
{
    private const string Token = """{"token":"t"}""";

    private const string HubJson = """
        {
          "money": 150,
          "fish": [{ "catchId": 7, "speciesId": 1, "name": "Perch", "rarity": "common", "weightKg": 0.65,
                     "lengthCm": 27.5, "laneNumber": 1, "caughtAt": "2026-12-01T10:00:00Z", "price": 10 }],
          "equipment": [{ "id": 1, "type": "rod", "name": "Carbon Rod", "price": 200, "power": 1,
                          "owned": false, "inUse": false }],
          "gear": { "rodPower": 0, "baitPower": 0, "linePower": 0 }
        }
        """;

    [Fact]
    public async Task The_hub_is_read_from_the_api()
    {
        var hub = await new HubClient(new FakeApi(FakeApi.Answer(HttpStatusCode.OK, HubJson)).Client).GetAsync();

        Assert.Equal(150, hub.Money);
        Assert.Equal(10, hub.Fish.Single().Price);
        Assert.Equal("rod", hub.Equipment.Single().Type);
    }

    [Fact]
    public async Task Not_enough_money_shows_the_api_message()
    {
        var problem = """{"title":"Not enough money","detail":"Carbon Rod costs 200, and you don't have enough money."}""";
        var api = new FakeApi(FakeApi.Answer(HttpStatusCode.OK, Token), FakeApi.Answer(HttpStatusCode.Conflict, problem));

        var (hub, error) = await new HubClient(api.Client).BuyAsync(1);

        Assert.Null(hub);
        Assert.Equal("Carbon Rod costs 200, and you don't have enough money.", error!.Message);
        Assert.Equal("Not enough money", error.Title);
    }

    [Fact]
    public async Task A_timeout_on_sell_shows_no_connection()
    {
        var api = new FakeApi(FakeApi.Answer(HttpStatusCode.OK, Token), FakeApi.TimesOut);

        var (hub, error) = await new HubClient(api.Client).SellAsync([7]);

        Assert.Null(hub);
        Assert.Same(ApiError.NoConnection, error);
    }

    [Fact]
    public async Task A_timeout_when_loading_counts_as_a_connection_error()
    {
        var timeout = await Record.ExceptionAsync(() => new HubClient(new FakeApi(FakeApi.TimesOut).Client).GetAsync());

        Assert.True(timeout is not null && ApiError.IsConnectionError(timeout), timeout?.GetType().Name);
    }
}
