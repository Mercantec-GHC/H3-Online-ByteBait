using System.Net;
using ByteBait.Client.Api;
using ByteBait.Client.Opla;

namespace ByteBait.Api.Tests;

// The game's calls for the Oplà's WiFi token (S3.9) when the API answers or doesn't (see FakeApi)
public class ClientOplaWifiTests
{
    private const string Token = """{"token":"t"}""";

    [Fact]
    public async Task A_new_token_is_read_from_the_answer()
    {
        var created = """{"token":"abcdefghijklmnopqrstuvwxyz012345","createdAt":"2026-12-02T09:00:00Z"}""";
        var api = new FakeApi(FakeApi.Answer(HttpStatusCode.OK, Token), FakeApi.Answer(HttpStatusCode.Created, created));

        var (token, error) = await new OplaWifiClient(api.Client).CreateAsync();

        Assert.Null(error);
        Assert.Equal("abcdefghijklmnopqrstuvwxyz012345", token!.Token);
    }

    [Fact]
    public async Task A_timeout_on_delete_shows_no_connection()
    {
        var api = new FakeApi(FakeApi.Answer(HttpStatusCode.OK, Token), FakeApi.TimesOut);

        Assert.Same(ApiError.NoConnection, await new OplaWifiClient(api.Client).DeleteAsync());
    }

    [Fact]
    public async Task The_status_is_read_from_the_api()
    {
        var api = new FakeApi(FakeApi.Answer(HttpStatusCode.OK, """{"hasToken":true,"createdAt":"2026-12-02T09:00:00Z","connected":true}"""));

        var status = await new OplaWifiClient(api.Client).GetStatusAsync();

        Assert.True(status.HasToken);
        Assert.True(status.Connected);
    }
}
