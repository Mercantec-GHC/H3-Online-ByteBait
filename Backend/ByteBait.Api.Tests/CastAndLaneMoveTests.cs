using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ByteBait.Data;
using ByteBait.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace ByteBait.Api.Tests;

// The tests below wait for other database connections to block, so they don't run next to other test classes
[CollectionDefinition(nameof(CastAndLaneMoveTests), DisableParallelization = true)]
public sealed class CastAndLaneMoveCollection;

// A player's cast and an admin moving the species to another lane at the same moment (see FishSpeciesLocks).
// Each test pauses the first request halfway by locking a row only this test uses, starts the second request,
// waits until PostgreSQL shows it waiting, and then lets the first one finish.
[Collection(nameof(CastAndLaneMoveTests))]
public sealed class CastAndLaneMoveTests : IClassFixture<ApiFactory>, IAsyncLifetime
{
    private readonly ApiFactory _factory;
    private TestPlayer _admin = null!;
    private TestLevel _level = null!;     // the lane the cast is on, with the species that gets moved
    private TestLevel _otherLane = null!; // where the admin moves it to, without species

    public CastAndLaneMoveTests(ApiFactory factory)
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
            _admin = await TestPlayer.RegisterAdminAsync(_factory);
            _level = await TestLevel.CreateAsync(_factory);
            _otherLane = await TestLevel.CreateAsync(_factory, withSpecies: false);
        }
    }

    public async Task DisposeAsync()
    {
        if (_admin is not null)
        {
            await _admin.DisposeAsync();
            await _level.DisposeAsync();
            await _otherLane.DisposeAsync();
        }
    }

    // The cast has picked the species and is saving when the move starts: the move must wait and be turned down
    [PostgresFact]
    public async Task Cast_first_then_the_move_is_turned_down()
    {
        var speciesId = _level.Species!.Id;
        var version = await VersionOfAsync(speciesId);

        // Saving a cast checks its level, so locking our level pauses the cast just before it is saved
        await using var blocker = await LockRowAsync("SELECT 1 FROM levels WHERE id = @id FOR UPDATE", _level.LevelId);
        var cast = CastAsync();
        await WaitUntilWaitingAsync("%INSERT INTO%casts%", blockedBy: blocker.ProcessId);

        var move = _admin.Client.PutAsJsonAsync($"/api/admin/species/{speciesId}", Move(speciesId, version));
        await WaitUntilWaitingAsync("%FOR UPDATE%", blockedBy: null);

        await blocker.CommitAsync();

        var castResponse = await cast;
        Assert.Equal(HttpStatusCode.Created, castResponse.StatusCode);
        var fish = (await castResponse.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fish");
        Assert.Equal(speciesId, fish.GetProperty("speciesId").GetInt32());
        Assert.Equal(HttpStatusCode.Conflict, (await move).StatusCode);

        await using var db = NewDbContext();
        Assert.Equal(_level.LaneId, (await db.FishSpecies.SingleAsync(s => s.Id == speciesId)).LaneId);
        Assert.Equal(speciesId, (await db.Casts.SingleAsync(c => c.LevelId == _level.LevelId)).FishSpeciesId);
    }

    // The move has locked the species and is saving when the cast starts: the cast must wait and only pick
    // from the species that are still on its lane afterwards
    [PostgresFact]
    public async Task Move_first_then_the_cast_picks_a_species_that_is_still_on_the_lane()
    {
        var movedId = _level.Species!.Id;
        var version = await VersionOfAsync(movedId);
        var stayingId = await AddSpeciesAsync(_level.LaneId);

        // Moving checks the new lane, so locking that lane pauses the move just before it is saved
        await using var blocker = await LockRowAsync("SELECT 1 FROM lanes WHERE id = @id FOR UPDATE", _otherLane.LaneId);
        var move = _admin.Client.PutAsJsonAsync($"/api/admin/species/{movedId}", Move(movedId, version));
        await WaitUntilWaitingAsync("%UPDATE%fish_species%SET%", blockedBy: blocker.ProcessId);

        var cast = CastAsync();
        await WaitUntilWaitingAsync("%FOR KEY SHARE%", blockedBy: null);

        await blocker.CommitAsync();

        Assert.Equal(HttpStatusCode.OK, (await move).StatusCode);
        var castResponse = await cast;
        Assert.Equal(HttpStatusCode.Created, castResponse.StatusCode);
        var fish = (await castResponse.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fish");
        Assert.Equal(stayingId, fish.GetProperty("speciesId").GetInt32());

        await using var db = NewDbContext();
        Assert.Equal(_otherLane.LaneId, (await db.FishSpecies.SingleAsync(s => s.Id == movedId)).LaneId);
        var saved = await db.Casts.Include(c => c.FishSpecies).SingleAsync(c => c.LevelId == _level.LevelId);
        Assert.Equal(_level.LaneId, saved.FishSpecies!.LaneId);
    }

    // ---------- Helpers ----------

    private Task<HttpResponseMessage> CastAsync() => _admin.Client.PostAsJsonAsync("/api/casts", new
    {
        zone = "green",
        strength = 0.8,
        castAt = "2026-11-30T09:15:30Z",
        levelId = _level.LevelId,
    });

    private object Move(int speciesId, uint version) => new
    {
        laneId = _otherLane.LaneId,
        name = $"moved-{speciesId}",
        rarity = "common",
        depth = "deep",
        minWeightKg = TestLevel.MinWeightKg,
        maxWeightKg = TestLevel.MaxWeightKg,
        minLengthCm = TestLevel.MinLengthCm,
        maxLengthCm = TestLevel.MaxLengthCm,
        price = 10,
        version,
    };

    private async Task<int> AddSpeciesAsync(int laneId)
    {
        await using var db = NewDbContext();
        var species = new FishSpecies
        {
            LaneId = laneId,
            Name = $"stays-{Guid.NewGuid():N}"[..30],
            Rarity = Rarity.Common,
            Depth = WaterDepth.Deep,
            MinWeightKg = TestLevel.MinWeightKg,
            MaxWeightKg = TestLevel.MaxWeightKg,
            MinLengthCm = TestLevel.MinLengthCm,
            MaxLengthCm = TestLevel.MaxLengthCm,
            Price = 10,
        };
        db.Add(species);
        await db.SaveChangesAsync();
        return species.Id;
    }

    private async Task<uint> VersionOfAsync(int id) =>
        (await _admin.Client.GetFromJsonAsync<JsonElement>($"/api/admin/species/{id}")).GetProperty("version").GetUInt32();

    // A fresh context, so the checks read what is in the database now
    private DatabaseScope NewDbContext() => new(_factory.Services.CreateAsyncScope());

    private sealed class DatabaseScope(AsyncServiceScope scope) : IAsyncDisposable
    {
        public DbSet<FishSpecies> FishSpecies => Db.FishSpecies;

        public DbSet<Cast> Casts => Db.Casts;

        public void Add(object entity) => Db.Add(entity);

        public Task SaveChangesAsync() => Db.SaveChangesAsync();

        private ByteBaitDbContext Db => scope.ServiceProvider.GetRequiredService<ByteBaitDbContext>();

        public ValueTask DisposeAsync() => scope.DisposeAsync();
    }

    // Locks one row in a transaction of its own, on its own connection. Committing or disposing lets go of it.
    private static async Task<RowLock> LockRowAsync(string sql, int id)
    {
        var connection = new NpgsqlConnection(ApiFactory.ConnectionString);
        await connection.OpenAsync();
        var transaction = await connection.BeginTransactionAsync();
        await using var command = new NpgsqlCommand(sql, connection, transaction);
        command.Parameters.AddWithValue("id", id);
        await command.ExecuteNonQueryAsync();
        return new RowLock(connection, transaction);
    }

    private sealed class RowLock(NpgsqlConnection connection, NpgsqlTransaction transaction) : IAsyncDisposable
    {
        // The connection's process id in PostgreSQL, to see who is waiting for this lock
        public int ProcessId => connection.ProcessID;

        public Task CommitAsync() => transaction.CommitAsync();

        public async ValueTask DisposeAsync()
        {
            await transaction.DisposeAsync();
            await connection.DisposeAsync();
        }
    }

    // Waits until a connection running a query like the pattern is waiting for a lock (held by blockedBy, if given)
    private static async Task WaitUntilWaitingAsync(string queryPattern, int? blockedBy)
    {
        await using var connection = new NpgsqlConnection(ApiFactory.ConnectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand(
            """
            SELECT EXISTS (
                SELECT 1 FROM pg_stat_activity
                WHERE wait_event_type = 'Lock' AND query ILIKE @pattern
                  AND (@blocker = 0 OR @blocker = ANY (pg_blocking_pids(pid))))
            """,
            connection);
        command.Parameters.AddWithValue("pattern", queryPattern);
        command.Parameters.AddWithValue("blocker", blockedBy ?? 0);

        var deadline = DateTime.UtcNow.AddSeconds(15);
        while (DateTime.UtcNow < deadline)
        {
            if ((bool)(await command.ExecuteScalarAsync())!)
            {
                return;
            }

            await Task.Delay(50);
        }

        Assert.Fail($"No query like '{queryPattern}' started waiting for a lock");
    }
}
