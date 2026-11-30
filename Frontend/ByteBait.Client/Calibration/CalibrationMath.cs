// Works out the player's calibration from the measurements (S3.17). Kept apart from the page, so it can be tested.
namespace ByteBait.Client.Calibration;

public static class CalibrationMath
{
    // Softer than this is noise, not a motion the game can tell apart
    public const double MinMotionG = 0.15;

    // A yank must be clearly harder than every hook, or the two get mixed up in the fight
    public const double YankOverHook = 1.15;

    // Null and a message for the player when the tries can't be told apart
    public static (PlayerCalibration? Calibration, string? Problem) Compute(
        string grip,
        RestMeasurement rest,
        IReadOnlyList<MoveMeasurement> hooks,
        IReadOnlyList<MoveMeasurement> yanks,
        IReadOnlyList<MoveMeasurement> rights,
        IReadOnlyList<MoveMeasurement> lefts)
    {
        var up = Normalize(new Vec(rest.X, rest.Y, rest.Z) / 1000.0);
        if (up is null)
        {
            return (null, "The rest position wasn't measured. Hold the Oplà still and start again.");
        }

        // "Right" is found from the first sideways push of every pull. Left pulls count the opposite way.
        var rightPushes = rights.Select(m => Sideways(m, up.Value)).ToList();
        var leftPushes = lefts.Select(m => Sideways(m, up.Value)).ToList();
        if (rightPushes.Concat(leftPushes).Any(p => p.Length < MinMotionG))
        {
            return (null, "A pull to the side was too soft. Start each pull with a firm push to the side.");
        }

        var sum = rightPushes.Aggregate(Vec.Zero, (total, p) => total + p / p.Length)
                - leftPushes.Aggregate(Vec.Zero, (total, p) => total + p / p.Length);
        if (Normalize(sum) is not { } right)
        {
            return (null, "Left and right looked the same. Pull clearly to each side.");
        }

        var rightAmounts = rightPushes.Select(p => p.Dot(right)).ToList();
        var leftAmounts = leftPushes.Select(p => -p.Dot(right)).ToList();
        if (rightAmounts.Concat(leftAmounts).Any(a => a <= 0))
        {
            return (null, "A pull went the wrong way. Pull right when asked for right, and left for left.");
        }

        var hookUps = hooks.Select(m => m.Up / 1000.0).ToList();
        var yankUps = yanks.Select(m => m.Up / 1000.0).ToList();
        if (hookUps.Any(u => u < MinMotionG))
        {
            return (null, "A pull up was too soft. Pull up like you set the hook.");
        }

        if (yankUps.Min() < hookUps.Max() * YankOverHook)
        {
            return (null, "A yank wasn't clearly harder than the pulls up. Make the yank a short, hard pull.");
        }

        var sideUps = rights.Concat(lefts).Select(m => m.Up / 1000.0);

        return (new PlayerCalibration(
            grip,
            rest.X / 1000.0, rest.Y / 1000.0, rest.Z / 1000.0,
            right.X, right.Y, right.Z,
            hookUps.Average(), yankUps.Average(), rightAmounts.Average(), leftAmounts.Average(), sideUps.Average()), null);
    }

    // The lines that put the calibration to use on the Oplà, in milli-g (docs/protocol.md section 11).
    // Each line is at most 32 characters, so the values are capped at 9999.
    public static IReadOnlyList<string> OplaLines(PlayerCalibration c)
    {
        var hook = Math.Min(Milli(c.HookG, 1), 9998);
        var yank = Math.Max(Milli(c.YankG, 1), hook + 1);   // still larger after rounding and capping
        return
        [
            $"REST:{Milli(c.RestX)},{Milli(c.RestY)},{Milli(c.RestZ)}",
            $"RIGHT:{Milli(c.RightX)},{Milli(c.RightY)},{Milli(c.RightZ)}",
            $"MOVES:{hook},{yank},{Milli(c.RightG, 1)},{Milli(c.LeftG, 1)},{Milli(c.SideUpG)}",
        ];
    }

    private static int Milli(double value, int min = -9999) => Math.Clamp((int)Math.Round(value * 1000), min, 9999);

    // The first sideways push with any upward part removed, in g
    private static Vec Sideways(MoveMeasurement m, Vec up)
    {
        var push = new Vec(m.Hx, m.Hy, m.Hz) / 1000.0;
        return push - up * push.Dot(up);
    }

    private static Vec? Normalize(Vec v) => v.Length < 1e-6 ? null : v / v.Length;

    private readonly record struct Vec(double X, double Y, double Z)
    {
        public static readonly Vec Zero = new(0, 0, 0);

        public double Length => Math.Sqrt(X * X + Y * Y + Z * Z);

        public double Dot(Vec o) => X * o.X + Y * o.Y + Z * o.Z;

        public static Vec operator +(Vec a, Vec b) => new(a.X + b.X, a.Y + b.Y, a.Z + b.Z);

        public static Vec operator -(Vec a, Vec b) => new(a.X - b.X, a.Y - b.Y, a.Z - b.Z);

        public static Vec operator *(Vec a, double s) => new(a.X * s, a.Y * s, a.Z * s);

        public static Vec operator /(Vec a, double s) => new(a.X / s, a.Y / s, a.Z / s);
    }
}
