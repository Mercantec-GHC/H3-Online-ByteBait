namespace ByteBait.Data.Entities;

// The player's own Oplà calibration (S3.17). The game measures it the first time and works out the limits,
// so a hook, a yank and a pull to each side are recognised however the player holds the Oplà.
// Saved on the account, so it follows the player to another PC.
public class PlayerCalibration
{
    public Guid PlayerId { get; set; }

    public Player Player { get; set; } = null!;

    public Grip Grip { get; set; }

    // The rest position in g, measured while the player holds the Oplà still
    public double RestX { get; set; }

    public double RestY { get; set; }

    public double RestZ { get; set; }

    // The player's limits in g. A yank is a harder pull up than a hook, so YankG is larger than HookG.
    public double HookG { get; set; }

    public double YankG { get; set; }

    public double RightG { get; set; }

    public double LeftG { get; set; }

    // UTC, set every time the player calibrates
    public DateTime CalibratedAt { get; set; }
}
