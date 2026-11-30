namespace ByteBait.Data.Entities;

// The player's own Oplà calibration (S3.17). The game measures the player's motions the first time, so a hook,
// a yank and a pull to each side are recognised however the player holds the Oplà and however they move.
// Saved on the account, so it follows the player to another PC.
//
// Every motion is stored as how far it typically goes in three directions (g):
//  - Up: along gravity, from the rest position
//  - Side: along the player's "right" (+) or "left" (-)
//  - Fwd: the third direction, forward or back. A yank pulled back like a reverse cast shows up here.
// The Oplà sends the motion that a new movement is closest to (docs/protocol.md section 11).
public class PlayerCalibration
{
    public Guid PlayerId { get; set; }

    public Player Player { get; set; } = null!;

    public Grip Grip { get; set; }

    // The rest position in g, measured while the player holds the Oplà still
    public double RestX { get; set; }

    public double RestY { get; set; }

    public double RestZ { get; set; }

    // The direction the player calls "right", as a unit vector in the Oplà sensor's axes. It depends on the grip,
    // so a fixed sensor axis can't be used.
    public double RightX { get; set; }

    public double RightY { get; set; }

    public double RightZ { get; set; }

    // Pull up (HOOK)
    public double HookUpG { get; set; }

    public double HookSideG { get; set; }

    public double HookFwdG { get; set; }

    // Yank: the player's own hard pull, e.g. up or back
    public double YankUpG { get; set; }

    public double YankSideG { get; set; }

    public double YankFwdG { get; set; }

    // Pull right (TILT:R). RightSideG is above 0.
    public double RightUpG { get; set; }

    public double RightSideG { get; set; }

    public double RightFwdG { get; set; }

    // Pull left (TILT:L). LeftSideG is below 0.
    public double LeftUpG { get; set; }

    public double LeftSideG { get; set; }

    public double LeftFwdG { get; set; }

    // UTC, set every time the player calibrates
    public DateTime CalibratedAt { get; set; }
}
