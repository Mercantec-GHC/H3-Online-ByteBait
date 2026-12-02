using System.Net;
using ByteBait.Client.Aquarium;
using ByteBait.Client.Api;
using static ByteBait.Api.Tests.FakeApi;

namespace ByteBait.Api.Tests;

// The aquarium's client (S3.6) when a shared link is wrong or the API doesn't answer (see FakeApi)
public class ClientAquariumTests
{
    [Fact]
    public async Task A_shared_aquarium_that_isnt_shared_is_null_and_not_an_error()
    {
        var aquarium = new AquariumClient(new FakeApi(Answer(HttpStatusCode.NotFound, """{"title":"Aquarium not found"}""")).Client);

        Assert.Null(await aquarium.GetSharedAsync("NoSuchCode"));
    }

    [Fact]
    public async Task A_shared_aquarium_shows_the_owner_and_the_fish()
    {
        var aquarium = new AquariumClient(new FakeApi(Answer(HttpStatusCode.OK, """
            {"userName":"Frederik","fish":[{"catchId":4,"speciesId":2,"name":"Pike","rarity":"legendary","weightKg":7.5,
             "lengthCm":91.2,"laneNumber":1,"laneName":"Nordborg Lake","levelNumber":2,"caughtAt":"2026-12-02T09:15:00Z"}]}
            """)).Client);

        var shared = await aquarium.GetSharedAsync("AbC123xyz0");

        Assert.Equal("Frederik", shared!.UserName);
        Assert.Equal("Pike", Assert.Single(shared.Fish).Name);
    }

    [Fact]
    public async Task A_timeout_when_keeping_a_fish_shows_no_connection()
    {
        var aquarium = new AquariumClient(new FakeApi(Answer(HttpStatusCode.OK, """{"token":"t"}"""), TimesOut).Client);

        Assert.Same(ApiError.NoConnection, await aquarium.KeepAsync(4));
    }
}
