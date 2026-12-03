using ByteBait.Api.Game;

namespace ByteBait.Api.Tests;

// Which levels a player may play (S3.2): step by step. No database, so these run everywhere.
public class ProgressionTests
{
    // Two lanes with two levels each, like the seeded lanes. Level ids are lane * 10 + level.
    private static List<LevelState> TwoLanes(int lane1Level1 = 0, int lane1Level2 = 0, int lane2Level1 = 0, int lane2Level2 = 0) =>
    [
        new(11, LaneId: 1, LaneNumber: 1, LevelNumber: 1, RequiredFish: 5, CaughtFish: lane1Level1),
        new(12, LaneId: 1, LaneNumber: 1, LevelNumber: 2, RequiredFish: 5, CaughtFish: lane1Level2),
        new(21, LaneId: 2, LaneNumber: 2, LevelNumber: 1, RequiredFish: 7, CaughtFish: lane2Level1),
        new(22, LaneId: 2, LaneNumber: 2, LevelNumber: 2, RequiredFish: 8, CaughtFish: lane2Level2),
    ];

    [Fact]
    public void A_new_player_can_only_play_the_first_level()
    {
        Assert.Equal([11], Progression.UnlockedLevelIds(TwoLanes()));
    }

    [Fact]
    public void Clearing_level_1_opens_level_2_on_the_same_lane()
    {
        Assert.Equal([11], Progression.UnlockedLevelIds(TwoLanes(lane1Level1: 4)));
        Assert.Equal([11, 12], Progression.UnlockedLevelIds(TwoLanes(lane1Level1: 5)).Order());
    }

    [Fact]
    public void The_next_lane_opens_when_both_levels_on_the_lane_before_are_cleared()
    {
        Assert.DoesNotContain(21, Progression.UnlockedLevelIds(TwoLanes(lane1Level1: 5, lane1Level2: 4)));

        var unlocked = Progression.UnlockedLevelIds(TwoLanes(lane1Level1: 5, lane1Level2: 5));

        Assert.Equal([11, 12, 21], unlocked.Order());
    }

    [Fact]
    public void Cleared_levels_stay_playable()
    {
        var unlocked = Progression.UnlockedLevelIds(TwoLanes(lane1Level1: 9, lane1Level2: 5, lane2Level1: 7, lane2Level2: 8));

        Assert.Equal([11, 12, 21, 22], unlocked.Order());
    }

    // Progress is counted, not stored: if the admin raises the requirement, the next level locks again
    [Fact]
    public void A_harder_level_1_locks_level_2_again()
    {
        var levels = TwoLanes(lane1Level1: 5, lane1Level2: 2);
        levels[0] = levels[0] with { RequiredFish = 6 };

        Assert.Equal([11], Progression.UnlockedLevelIds(levels));
    }

    [Fact]
    public void A_lane_without_a_lane_just_before_it_is_open()
    {
        List<LevelState> levels = [new(1, LaneId: 7, LaneNumber: 5000, LevelNumber: 1, RequiredFish: 2, CaughtFish: 0)];

        Assert.Equal([1], Progression.UnlockedLevelIds(levels));
    }

    [Fact]
    public void A_lane_is_cleared_when_all_its_levels_are()
    {
        var cleared = Progression.ClearedLanes(TwoLanes(lane1Level1: 5, lane1Level2: 5, lane2Level1: 7));

        Assert.True(cleared[1]);
        Assert.False(cleared[2]);
        Assert.True(Progression.LaneUnlocked(cleared, 2));
        Assert.False(Progression.LaneUnlocked(cleared, 3));
        Assert.True(Progression.LaneUnlocked(cleared, 1));
    }
}
