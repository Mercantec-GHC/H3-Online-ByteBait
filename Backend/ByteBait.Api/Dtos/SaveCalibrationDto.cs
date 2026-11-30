using System.ComponentModel.DataAnnotations;
using ByteBait.Data.Entities;

namespace ByteBait.Api.Dtos;

// Request body for PUT /api/account/calibration (S3.17, see docs/api-contract.md).
// The game measures the values and works out the limits. The database has the same rules as check constraints,
// but this way the game gets a message per field.
public class SaveCalibrationDto : IValidatableObject
{
    [Required]
    [AllowedValues("horizontal", "vertical", ErrorMessage = "Grip must be 'horizontal' or 'vertical'.")]
    public string? Grip { get; set; }

    // The rest position in g. Gravity is 1 g, so each axis is between -2 and 2 with room for noise.
    [Required]
    [Range(-2.0, 2.0, ErrorMessage = "RestX must be between -2 and 2 g.")]
    public double? RestX { get; set; }

    [Required]
    [Range(-2.0, 2.0, ErrorMessage = "RestY must be between -2 and 2 g.")]
    public double? RestY { get; set; }

    [Required]
    [Range(-2.0, 2.0, ErrorMessage = "RestZ must be between -2 and 2 g.")]
    public double? RestZ { get; set; }

    // The direction the player calls "right", a unit vector in the sensor's axes
    [Required]
    [Range(-1.0, 1.0, ErrorMessage = "RightX must be between -1 and 1.")]
    public double? RightX { get; set; }

    [Required]
    [Range(-1.0, 1.0, ErrorMessage = "RightY must be between -1 and 1.")]
    public double? RightY { get; set; }

    [Required]
    [Range(-1.0, 1.0, ErrorMessage = "RightZ must be between -1 and 1.")]
    public double? RightZ { get; set; }

    // The player's typical motions in g. Above 0, and at most 16 g, the most the Oplà's sensor can measure.
    [Required]
    [Range(0.01, 16.0, ErrorMessage = "HookG must be between 0.01 and 16 g.")]
    public double? HookG { get; set; }

    [Required]
    [Range(0.01, 16.0, ErrorMessage = "YankG must be between 0.01 and 16 g.")]
    public double? YankG { get; set; }

    [Required]
    [Range(0.01, 16.0, ErrorMessage = "RightG must be between 0.01 and 16 g.")]
    public double? RightG { get; set; }

    [Required]
    [Range(0.01, 16.0, ErrorMessage = "LeftG must be between 0.01 and 16 g.")]
    public double? LeftG { get; set; }

    // How far a pull to the side also goes up. Can be below 0 if the player pulls a little down.
    [Required]
    [Range(-16.0, 16.0, ErrorMessage = "SideUpG must be between -16 and 16 g.")]
    public double? SideUpG { get; set; }

    // Runs after the checks above, so the values are there
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        // Otherwise every hook would also count as a yank
        if (YankG <= HookG)
        {
            yield return new ValidationResult("YankG must be larger than HookG.", ["yankG"]);
        }

        // A direction, so its length is 1. Some room for rounding.
        var length = Math.Sqrt(RightX!.Value * RightX.Value + RightY!.Value * RightY.Value + RightZ!.Value * RightZ.Value);
        if (Math.Abs(length - 1.0) > 0.05)
        {
            yield return new ValidationResult("RightX, RightY and RightZ must be a direction with length 1.", ["rightX"]);
        }
    }

    public void CopyTo(PlayerCalibration calibration)
    {
        calibration.Grip = Enum.Parse<Grip>(Grip!, ignoreCase: true);
        calibration.RestX = RestX!.Value;
        calibration.RestY = RestY!.Value;
        calibration.RestZ = RestZ!.Value;
        calibration.RightX = RightX!.Value;
        calibration.RightY = RightY!.Value;
        calibration.RightZ = RightZ!.Value;
        calibration.HookG = HookG!.Value;
        calibration.YankG = YankG!.Value;
        calibration.RightG = RightG!.Value;
        calibration.LeftG = LeftG!.Value;
        calibration.SideUpG = SideUpG!.Value;
    }
}
