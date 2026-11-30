// Works out the player's calibration from the measurements (S3.17). Kept apart from the page, so it can be tested.
//
// Every motion becomes a point in three directions: up (along gravity), side (along the player's "right") and fwd
// (the third direction, forward or back). The Oplà later sends the motion whose point a new movement is closest to,
// so the player decides what each motion looks like. A yank can be a hard pull up or back like a reverse cast.
namespace ByteBait.Client.Calibration;

public static class CalibrationMath
{
    // Softer than this is noise, not a motion the game can tell apart
    public const double MinMotionG = 0.15;

    public const string Hook = "Pull up";
    public const string Yank = "Yank";
    public const string Right = "Pull right";
    public const string Left = "Pull left";

    // Null and a message for the player when the tries can't be told apart
    public static (PlayerCalibration? Calibration, string? Problem) Compute(
        string grip,
        RestMeasurement rest,
        IReadOnlyList<MoveMeasurement> hooks,
        IReadOnlyList<MoveMeasurement> yanks,
        IReadOnlyList<MoveMeasurement> rights,
        IReadOnlyList<MoveMeasurement> lefts)
    {
        if (Normalize(new Vec(rest.X, rest.Y, rest.Z) / 1000.0) is not { } up)
        {
            return (null, "The rest position wasn't measured. Hold the Oplà still and start again.");
        }

        // "Right" comes from the first sideways push of every pull. Left pulls count the opposite way.
        var rightPushes = rights.Select(m => Across(m, up)).ToList();
        var leftPushes = lefts.Select(m => Across(m, up)).ToList();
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

        var forward = up.Cross(right);   // the Oplà works out the same direction (motion.cpp)

        var tries = new Dictionary<string, List<Vec>>
        {
            [Hook] = hooks.Select(m => Point(m, up, right, forward)).ToList(),
            [Yank] = yanks.Select(m => Point(m, up, right, forward)).ToList(),
            [Right] = rights.Select(m => Point(m, up, right, forward)).ToList(),
            [Left] = lefts.Select(m => Point(m, up, right, forward)).ToList(),
        };

        if (tries[Right].Any(p => p.Y <= 0) || tries[Left].Any(p => p.Y >= 0))
        {
            return (null, "A pull went the wrong way. Pull right when asked for right, and left for left.");
        }

        foreach (var (name, points) in tries)
        {
            if (points.Any(p => p.Length < MinMotionG))
            {
                return (null, $"A try at \"{name}\" was too soft. Make every move clear.");
            }
        }

        var typical = tries.ToDictionary(t => t.Key, t => Average(t.Value));

        // Every try must be closest to its own motion, or the Oplà would mix them up in the fight
        foreach (var (name, points) in tries)
        {
            foreach (var point in points)
            {
                var closest = typical.MinBy(t => (t.Value - point).Length).Key;
                if (closest != name)
                {
                    return (null, $"A \"{name}\" looked like \"{closest}\". Make the moves more different and try again.");
                }
            }
        }

        var (h, y, r, l) = (typical[Hook], typical[Yank], typical[Right], typical[Left]);
        return (new PlayerCalibration(
            grip,
            rest.X / 1000.0, rest.Y / 1000.0, rest.Z / 1000.0,
            right.X, right.Y, right.Z,
            h.X, h.Y, h.Z,
            y.X, y.Y, y.Z,
            r.X, r.Y, r.Z,
            l.X, l.Y, l.Z), null);
    }

    // The lines that put the calibration to use on the Oplà, in milli-g (docs/protocol.md section 11).
    // Each line is at most 32 characters, so the values are capped at 9999.
    public static IReadOnlyList<string> OplaLines(PlayerCalibration c) =>
    [
        $"REST:{Milli(c.RestX)},{Milli(c.RestY)},{Milli(c.RestZ)}",
        $"RIGHT:{Milli(c.RightX)},{Milli(c.RightY)},{Milli(c.RightZ)}",
        $"MOVE:H,{Milli(c.HookUpG)},{Milli(c.HookSideG)},{Milli(c.HookFwdG)}",
        $"MOVE:Y,{Milli(c.YankUpG)},{Milli(c.YankSideG)},{Milli(c.YankFwdG)}",
        $"MOVE:R,{Milli(c.RightUpG)},{Math.Max(Milli(c.RightSideG), 1)},{Milli(c.RightFwdG)}",
        $"MOVE:L,{Milli(c.LeftUpG)},{Math.Min(Milli(c.LeftSideG), -1)},{Milli(c.LeftFwdG)}",
    ];

    private static int Milli(double value) => Math.Clamp((int)Math.Round(value * 1000), -9999, 9999);

    // The first push with the upward part removed, in g
    private static Vec Across(MoveMeasurement m, Vec up)
    {
        var push = new Vec(m.Hx, m.Hy, m.Hz) / 1000.0;
        return push - up * push.Dot(up);
    }

    // X = up, Y = side (+ right), Z = fwd
    private static Vec Point(MoveMeasurement m, Vec up, Vec right, Vec forward)
    {
        var push = Across(m, up);
        return new Vec(m.Up / 1000.0, push.Dot(right), push.Dot(forward));
    }

    private static Vec Average(List<Vec> points) => points.Aggregate(Vec.Zero, (total, p) => total + p) / points.Count;

    private static Vec? Normalize(Vec v) => v.Length < 1e-6 ? null : v / v.Length;

    private readonly record struct Vec(double X, double Y, double Z)
    {
        public static readonly Vec Zero = new(0, 0, 0);

        public double Length => Math.Sqrt(X * X + Y * Y + Z * Z);

        public double Dot(Vec o) => X * o.X + Y * o.Y + Z * o.Z;

        public Vec Cross(Vec o) => new(Y * o.Z - Z * o.Y, Z * o.X - X * o.Z, X * o.Y - Y * o.X);

        public static Vec operator +(Vec a, Vec b) => new(a.X + b.X, a.Y + b.Y, a.Z + b.Z);

        public static Vec operator -(Vec a, Vec b) => new(a.X - b.X, a.Y - b.Y, a.Z - b.Z);

        public static Vec operator *(Vec a, double s) => new(a.X * s, a.Y * s, a.Z * s);

        public static Vec operator /(Vec a, double s) => new(a.X / s, a.Y / s, a.Z / s);
    }
}
