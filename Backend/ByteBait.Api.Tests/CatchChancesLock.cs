using Npgsql;

namespace ByteBait.Api.Tests;

// AdminBalanceEndpointTests changes the catch chances for a moment, and a Data test checks the seeded values.
// The two test projects run at the same time, so both take this PostgreSQL advisory lock while they touch the chances.
// The same class, with the same key, is in ByteBait.Data.Tests.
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
