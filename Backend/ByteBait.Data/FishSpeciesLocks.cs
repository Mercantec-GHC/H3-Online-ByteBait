using ByteBait.Data.Entities;
using Microsoft.EntityFrameworkCore;

namespace ByteBait.Data;

// A species that has been fished can't move to another lane, or old casts would point to a fish from another lake.
// A cast and a move at the same moment could both pass their check, so the two lock the species row in PostgreSQL
// and wait for each other. Both must run inside a transaction, so the lock is held until it commits.
//   Cast first: the move waits until the cast is saved, then sees the cast and is turned down.
//   Move first: the cast waits, and PostgreSQL checks the lane again, so the moved species is left out.
// xmin is selected too: it is FishSpecies.Version, and SELECT * leaves out system columns.
public static class FishSpeciesLocks
{
    // For a cast: the lane's species. FOR KEY SHARE lets other casts read them at the same time,
    // but a move (FOR UPDATE) has to wait until this cast is saved.
    public static Task<List<FishSpecies>> LaneSpeciesForCastAsync(
        this ByteBaitDbContext db, int laneId, CancellationToken cancellationToken = default) =>
        db.FishSpecies
            .FromSql($"SELECT *, xmin FROM fish_species WHERE lane_id = {laneId} FOR KEY SHARE")
            .ToListAsync(cancellationToken);

    // For an admin edit: the species, locked until the edit is saved. Waits for casts that are saving it right now.
    public static async Task<FishSpecies?> SpeciesForEditAsync(
        this ByteBaitDbContext db, int id, CancellationToken cancellationToken = default)
    {
        // ToListAsync and not SingleOrDefaultAsync: EF would wrap the SQL in a subquery with LIMIT
        var species = await db.FishSpecies
            .FromSql($"SELECT *, xmin FROM fish_species WHERE id = {id} FOR UPDATE")
            .ToListAsync(cancellationToken);

        return species.SingleOrDefault();
    }
}
