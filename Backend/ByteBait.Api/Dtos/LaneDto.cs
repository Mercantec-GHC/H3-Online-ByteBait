namespace ByteBait.Api.Dtos;

// GET /api/lanes (S3.2, see docs/api-contract.md, "Baner og niveauer"): the lanes with the player's progress

// Unlocked: the lane before it is cleared (lane 1 is always open). Completed: all its levels are cleared.
public record LaneDto(
    int Id,
    int Number,
    string Name,
    string City,
    bool Unlocked,
    bool Completed,
    IReadOnlyList<LaneLevelDto> Levels);

// Unlocked: the lane is open and the level before it on the lane is cleared. Completed: caughtFish >= requiredFish.
public record LaneLevelDto(
    int Id,
    int Number,
    int RequiredFish,
    int CaughtFish,
    bool Completed,
    bool Unlocked);
