using ByteBait.Client.Calibration;

namespace ByteBait.Api.Tests;

// The game's calibration maths (S3.17). The client has no C# test project of its own, so it is tested here.
public class CalibrationMathTests
{
    private static readonly MoveMeasurement[] Hooks = [new(900, 50, 0, 0), new(1000, -40, 20, 0), new(800, 0, 0, 0)];
    private static readonly MoveMeasurement[] Yanks = [new(2400, 0, 0, 0), new(2600, 30, 0, 0), new(2200, 0, 0, 0)];

    // Lying flat: gravity along z, "right" along x
    private static readonly RestMeasurement Flat = new(0, 0, 1000);

    [Fact]
    public void Finds_right_and_the_typical_motions_for_a_flat_grip()
    {
        MoveMeasurement[] rights = [new(300, 600, 50, 0), new(200, 700, -50, 0), new(400, 500, 0, 0)];
        MoveMeasurement[] lefts = [new(300, -500, 0, 0), new(100, -400, 40, 0), new(200, -600, -40, 0)];

        var (calibration, problem) = CalibrationMath.Compute("horizontal", Flat, Hooks, Yanks, rights, lefts);

        Assert.Null(problem);
        Assert.NotNull(calibration);
        Assert.Equal(1.0, calibration.RightX, 1);
        Assert.Equal(0.0, calibration.RightY, 1);
        Assert.Equal(0.9, calibration.HookG, 3);
        Assert.Equal(2.4, calibration.YankG, 3);
        Assert.Equal(0.6, calibration.RightG, 1);
        Assert.Equal(0.5, calibration.LeftG, 1);
        Assert.Equal(0.25, calibration.SideUpG, 3);
    }

    // Held upright: gravity along y, so "right" is another sensor axis. A fixed axis would miss it.
    [Fact]
    public void Finds_right_on_another_axis_for_an_upright_grip()
    {
        RestMeasurement upright = new(0, -1000, 0);
        MoveMeasurement[] rights = [new(200, 0, 0, 700), new(300, 50, 0, 600), new(250, -50, 0, 650)];
        MoveMeasurement[] lefts = [new(200, 0, 0, -700), new(300, 0, 0, -500), new(250, 0, 0, -600)];

        var (calibration, problem) = CalibrationMath.Compute("vertical", upright, Hooks, Yanks, rights, lefts);

        Assert.Null(problem);
        Assert.Equal(1.0, calibration!.RightZ, 1);
        Assert.Equal(0.0, calibration.RightX, 1);
        Assert.Equal("vertical", calibration.Grip);
    }

    [Fact]
    public void The_upward_part_of_a_side_pull_is_not_counted_as_sideways()
    {
        MoveMeasurement[] rights = [new(500, 600, 0, 400), new(500, 600, 0, 400), new(500, 600, 0, 400)];
        MoveMeasurement[] lefts = [new(500, -600, 0, 400), new(500, -600, 0, 400), new(500, -600, 0, 400)];

        var (calibration, _) = CalibrationMath.Compute("horizontal", Flat, Hooks, Yanks, rights, lefts);

        Assert.Equal(0.0, calibration!.RightZ, 3);
        Assert.Equal(0.6, calibration.RightG, 3);
    }

    [Fact]
    public void A_pull_the_wrong_way_is_a_problem()
    {
        MoveMeasurement[] rights = [new(300, 600, 0, 0), new(300, 600, 0, 0), new(300, -600, 0, 0)];
        MoveMeasurement[] lefts = [new(300, -500, 0, 0), new(300, -500, 0, 0), new(300, -500, 0, 0)];

        var (calibration, problem) = CalibrationMath.Compute("horizontal", Flat, Hooks, Yanks, rights, lefts);

        Assert.Null(calibration);
        Assert.Contains("wrong way", problem);
    }

    [Fact]
    public void A_yank_that_isnt_harder_than_the_hooks_is_a_problem()
    {
        MoveMeasurement[] rights = [new(300, 600, 0, 0), new(300, 600, 0, 0), new(300, 600, 0, 0)];
        MoveMeasurement[] lefts = [new(300, -500, 0, 0), new(300, -500, 0, 0), new(300, -500, 0, 0)];
        MoveMeasurement[] softYanks = [new(1050, 0, 0, 0), new(2400, 0, 0, 0), new(2400, 0, 0, 0)];

        var (calibration, problem) = CalibrationMath.Compute("horizontal", Flat, Hooks, softYanks, rights, lefts);

        Assert.Null(calibration);
        Assert.Contains("yank", problem);
    }

    [Fact]
    public void A_soft_side_pull_is_a_problem()
    {
        MoveMeasurement[] rights = [new(300, 600, 0, 0), new(300, 100, 0, 0), new(300, 600, 0, 0)];
        MoveMeasurement[] lefts = [new(300, -500, 0, 0), new(300, -500, 0, 0), new(300, -500, 0, 0)];

        var (calibration, problem) = CalibrationMath.Compute("horizontal", Flat, Hooks, Yanks, rights, lefts);

        Assert.Null(calibration);
        Assert.Contains("too soft", problem);
    }

    [Fact]
    public void Opla_lines_are_in_milli_g_and_fit_in_32_characters()
    {
        var calibration = new PlayerCalibration("horizontal", 0.012, -0.034, 0.998, 0.6, -0.8, 0, 0.9, 2.4, 0.61, 0.5, -0.25);

        var lines = CalibrationMath.OplaLines(calibration);

        Assert.Equal(["REST:12,-34,998", "RIGHT:600,-800,0", "MOVES:900,2400,610,500,-250"], lines);
    }

    [Fact]
    public void Opla_lines_are_capped_so_the_longest_still_fits()
    {
        var calibration = new PlayerCalibration("vertical", -1.5, -1.5, -1.5, -1, -1, -1, 12, 15, 11, 13, -14);

        var lines = CalibrationMath.OplaLines(calibration);

        Assert.All(lines, line => Assert.True(line.Length <= 32, line));
        Assert.Equal("MOVES:9998,9999,9999,9999,-9999", lines[2]);
    }
}
