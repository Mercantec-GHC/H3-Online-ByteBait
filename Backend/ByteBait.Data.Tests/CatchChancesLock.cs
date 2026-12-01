using Npgsql;

namespace ByteBait.Data.Tests;

// The admin panel's API tests change the catch chances for a moment (AdminBalanceEndpointTests), and the two test
// projects run at the same time. Both take this PostgreSQL advisory lock while they touch the chances, so a test here
// never sees the API test's values. The same class, with the same key, is in ByteBait.Api.Tests.
internal sealed class CatchChancesLock : IAsyncDisposable
{
    public const long Key = 360_007;

    private readonly NpgsqlConnection _connection;

    private CatchChancesLock(NpgsqlConnection connection) => _connection = connection;

    public static async Task<CatchChancesLock> TakeAsync(string connectionString)
    {
        var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand($"SELECT pg_advisory_lock({Key})", connection);
        await command.ExecuteNonQueryAsync();
        return new CatchChancesLock(connection);
    }

    // Unlocked on purpose: the connection goes back to the pool, and a pooled connection would keep the lock
    public async ValueTask DisposeAsync()
    {
        await using (var command = new NpgsqlCommand($"SELECT pg_advisory_unlock({Key})", _connection))
        {
            await command.ExecuteNonQueryAsync();
        }

        await _connection.DisposeAsync();
    }
}
