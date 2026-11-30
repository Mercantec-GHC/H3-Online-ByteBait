using ByteBait.Client.Calibration;

namespace ByteBait.Api.Tests;

// The game's calibration maths (S3.17). The client has no C# test project of its own, so it is tested here.
public class CalibrationMathTests
{
    // Measured on Bjarke's Oplà on 30/11, held upright (gravity mostly along -y)
    private static readonly RestMeasurement Upright = new(121, -972, 184);
    private static readonly MoveMeasurement[] RealHooks = [new(2719, -2199, -202, 506), new(1759, -1693, -177, 303)];
    private static readonly MoveMeasurement[] RealRights = [new(1018, 301, -244, -2384), new(804, -64, -224, -1951)];
    private static readonly MoveMeasurement[] RealLefts = [new(204, -1406, 235, 2627), new(255, -1671, 165, 2823)];

    // A yank pulled back like a reverse cast: little up, a hard push along +x (the opposite way of the hooks' push)
    private static readonly MoveMeasurement[] BackYanks = [new(300, 3800, 100, 0), new(200, 3500, 0, 100)];

    // Lying flat: gravity along z, "right" along x
    private static readonly RestMeasurement Flat = new(0, 0, 1000);
    private static readonly MoveMeasurement[] FlatHooks = [new(900, 0, 0, 0), new(1000, 0, 50, 0), new(800, 0, 0, 0)];
    private static readonly MoveMeasurement[] FlatYanks = [new(2400, 0, 0, 0), new(2600, 0, 0, 0), new(2200, 0, 0, 0)];
    private static readonly MoveMeasurement[] FlatRights = [new(300, 600, 0, 0), new(200, 700, 0, 0), new(400, 500, 0, 0)];
    private static readonly MoveMeasurement[] FlatLefts = [new(300, -500, 0, 0), new(100, -400, 0, 0), new(200, -600, 0, 0)];

    [Fact]
    public void Real_upright_measurements_give_right_on_the_z_axis_and_a_back_yank()
    {
        var (calibration, problem) = CalibrationMath.Compute("vertical", Upright, RealHooks, BackYanks, RealRights, RealLefts);

        Assert.Null(problem);
        Assert.NotNull(calibration);
        // "Right" is about -z for this grip, not the x axis the old firmware used
        Assert.True(calibration.RightZ < -0.9, $"RightZ was {calibration.RightZ}");
        Assert.True(calibration.RightSideG > 1.5);
        Assert.True(calibration.LeftSideG < -2.5);
        // The hooks go up, the yanks mostly go along the third direction
        Assert.True(calibration.HookUpG > 2.0);
        Assert.True(Math.Abs(calibration.YankFwdG) > 3.0);
        Assert.True(Math.Abs(calibration.YankFwdG) > calibration.YankUpG);
    }

    [Fact]
    public void A_flat_grip_with_yanks_up_works_too()
    {
        var (calibration, problem) = CalibrationMath.Compute("horizontal", Flat, FlatHooks, FlatYanks, FlatRights, FlatLefts);

        Assert.Null(problem);
        Assert.Equal(1.0, calibration!.RightX, 2);
        Assert.Equal(0.9, calibration.HookUpG, 3);
        Assert.Equal(2.4, calibration.YankUpG, 3);
        Assert.Equal(0.6, calibration.RightSideG, 3);
        Assert.Equal(-0.5, calibration.LeftSideG, 3);
        Assert.Equal(0.3, calibration.RightUpG, 3);
    }

    [Fact]
    public void The_upward_part_of_a_side_pull_is_not_counted_as_sideways()
    {
        MoveMeasurement[] rights = [new(500, 600, 0, 400), new(500, 600, 0, 400), new(500, 600, 0, 400)];
        MoveMeasurement[] lefts = [new(500, -600, 0, 400), new(500, -600, 0, 400), new(500, -600, 0, 400)];

        var (calibration, _) = CalibrationMath.Compute("horizontal", Flat, FlatHooks, FlatYanks, rights, lefts);

        Assert.Equal(0.0, calibration!.RightZ, 3);
        Assert.Equal(0.6, calibration.RightSideG, 3);
    }

    [Fact]
    public void A_pull_the_wrong_way_is_a_problem()
    {
        MoveMeasurement[] rights = [new(300, 600, 0, 0), new(300, 600, 0, 0), new(300, -600, 0, 0)];

        var (calibration, problem) = CalibrationMath.Compute("horizontal", Flat, FlatHooks, FlatYanks, rights, FlatLefts);

        Assert.Null(calibration);
        Assert.Contains("wrong way", problem);
    }

    // The failed test on 30/11: one of the "yanks" was softer than the hardest pull up
    [Fact]
    public void A_yank_that_looks_like_a_pull_up_is_a_problem()
    {
        MoveMeasurement[] mixedYanks = [new(1000, 0, 0, 0), new(2600, 0, 0, 0), new(2400, 0, 0, 0)];

        var (calibration, problem) = CalibrationMath.Compute("horizontal", Flat, FlatHooks, mixedYanks, FlatRights, FlatLefts);

        Assert.Null(calibration);
        Assert.Equal("A \"Yank\" looked like \"Pull up\". Make the moves more different and try again.", problem);
    }

    [Fact]
    public void A_soft_side_pull_is_a_problem()
    {
        MoveMeasurement[] rights = [new(300, 600, 0, 0), new(300, 100, 0, 0), new(300, 600, 0, 0)];

        var (calibration, problem) = CalibrationMath.Compute("horizontal", Flat, FlatHooks, FlatYanks, rights, FlatLefts);

        Assert.Null(calibration);
        Assert.Contains("too soft", problem);
    }

    [Fact]
    public void Opla_lines_are_in_milli_g_and_fit_in_32_characters()
    {
        var calibration = new PlayerCalibration("vertical", 0.121, -0.972, 0.184, 0.283, -0.144, -0.948,
            2.239, -1.05, 0.2, 0.25, 0.1, 3.65, 0.911, 2.123, -0.3, 0.23, -3.048, 0.4);

        var lines = CalibrationMath.OplaLines(calibration);

        Assert.Equal([
            "REST:121,-972,184", "RIGHT:283,-144,-948",
            "MOVE:H,2239,-1050,200", "MOVE:Y,250,100,3650", "MOVE:R,911,2123,-300", "MOVE:L,230,-3048,400",
        ], lines);
    }

    [Fact]
    public void Opla_lines_are_capped_so_the_longest_still_fits()
    {
        var calibration = new PlayerCalibration("vertical", -1.5, -1.5, -1.5, -1, -1, -1,
            -12, -15, -11, -13, -14, -16, -12, 12, -12, -12, -12, -12);

        var lines = CalibrationMath.OplaLines(calibration);

        Assert.All(lines, line => Assert.True(line.Length <= 32, line));
        Assert.Equal("MOVE:H,-9999,-9999,-9999", lines[2]);
    }
}
