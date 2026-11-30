using System.ComponentModel.DataAnnotations;
using ByteBait.Data.Entities;

namespace ByteBait.Api.Dtos;

// Request body for PUT /api/account/calibration (S3.17, see docs/api-contract.md).
// The game measures the motions and works out the values. Every motion is up, side and fwd in g (see PlayerCalibration).
public class SaveCalibrationDto : IValidatableObject
{
    private const double MaxG = 16.0;   // the most the Oplà's sensor can measure

    [Required]
    [AllowedValues("horizontal", "vertical", ErrorMessage = "Grip must be 'horizontal' or 'vertical'.")]
    public string? Grip { get; set; }

    // The rest position in g. Gravity is 1 g, so each axis is between -2 and 2 with room for noise.
    [Required, Range(-2.0, 2.0, ErrorMessage = "RestX must be between -2 and 2 g.")]
    public double? RestX { get; set; }

    [Required, Range(-2.0, 2.0, ErrorMessage = "RestY must be between -2 and 2 g.")]
    public double? RestY { get; set; }

    [Required, Range(-2.0, 2.0, ErrorMessage = "RestZ must be between -2 and 2 g.")]
    public double? RestZ { get; set; }

    // The direction the player calls "right", a unit vector in the sensor's axes
    [Required, Range(-1.0, 1.0, ErrorMessage = "RightX must be between -1 and 1.")]
    public double? RightX { get; set; }

    [Required, Range(-1.0, 1.0, ErrorMessage = "RightY must be between -1 and 1.")]
    public double? RightY { get; set; }

    [Required, Range(-1.0, 1.0, ErrorMessage = "RightZ must be between -1 and 1.")]
    public double? RightZ { get; set; }

    [Required, Range(-MaxG, MaxG, ErrorMessage = "HookUpG must be between -16 and 16 g.")]
    public double? HookUpG { get; set; }

    [Required, Range(-MaxG, MaxG, ErrorMessage = "HookSideG must be between -16 and 16 g.")]
    public double? HookSideG { get; set; }

    [Required, Range(-MaxG, MaxG, ErrorMessage = "HookFwdG must be between -16 and 16 g.")]
    public double? HookFwdG { get; set; }

    [Required, Range(-MaxG, MaxG, ErrorMessage = "YankUpG must be between -16 and 16 g.")]
    public double? YankUpG { get; set; }

    [Required, Range(-MaxG, MaxG, ErrorMessage = "YankSideG must be between -16 and 16 g.")]
    public double? YankSideG { get; set; }

    [Required, Range(-MaxG, MaxG, ErrorMessage = "YankFwdG must be between -16 and 16 g.")]
    public double? YankFwdG { get; set; }

    [Required, Range(-MaxG, MaxG, ErrorMessage = "RightUpG must be between -16 and 16 g.")]
    public double? RightUpG { get; set; }

    [Required, Range(0.01, MaxG, ErrorMessage = "RightSideG must be between 0.01 and 16 g: a pull right goes right.")]
    public double? RightSideG { get; set; }

    [Required, Range(-MaxG, MaxG, ErrorMessage = "RightFwdG must be between -16 and 16 g.")]
    public double? RightFwdG { get; set; }

    [Required, Range(-MaxG, MaxG, ErrorMessage = "LeftUpG must be between -16 and 16 g.")]
    public double? LeftUpG { get; set; }

    [Required, Range(-MaxG, -0.01, ErrorMessage = "LeftSideG must be between -16 and -0.01 g: a pull left goes left.")]
    public double? LeftSideG { get; set; }

    [Required, Range(-MaxG, MaxG, ErrorMessage = "LeftFwdG must be between -16 and 16 g.")]
    public double? LeftFwdG { get; set; }

    // Runs after the checks above, so the values are there
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        // A direction, so its length is 1. Some room for rounding.
        var length = Math.Sqrt(RightX!.Value * RightX.Value + RightY!.Value * RightY.Value + RightZ!.Value * RightZ.Value);
        if (Math.Abs(length - 1.0) > 0.05)
        {
            yield return new ValidationResult("RightX, RightY and RightZ must be a direction with length 1.", ["rightX"]);
        }
    }

    public void CopyTo(PlayerCalibration c)
    {
        c.Grip = Enum.Parse<Grip>(Grip!, ignoreCase: true);
        (c.RestX, c.RestY, c.RestZ) = (RestX!.Value, RestY!.Value, RestZ!.Value);
        (c.RightX, c.RightY, c.RightZ) = (RightX!.Value, RightY!.Value, RightZ!.Value);
        (c.HookUpG, c.HookSideG, c.HookFwdG) = (HookUpG!.Value, HookSideG!.Value, HookFwdG!.Value);
        (c.YankUpG, c.YankSideG, c.YankFwdG) = (YankUpG!.Value, YankSideG!.Value, YankFwdG!.Value);
        (c.RightUpG, c.RightSideG, c.RightFwdG) = (RightUpG!.Value, RightSideG!.Value, RightFwdG!.Value);
        (c.LeftUpG, c.LeftSideG, c.LeftFwdG) = (LeftUpG!.Value, LeftSideG!.Value, LeftFwdG!.Value);
    }
}
