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

    // The limits in g. Above 0, and at most 16 g, the most the Oplà's sensor can measure.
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

    // Runs after the checks above, so the values are there
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        // Otherwise every hook would also count as a yank
        if (YankG <= HookG)
        {
            yield return new ValidationResult("YankG must be larger than HookG.", ["yankG"]);
        }
    }

    public void CopyTo(PlayerCalibration calibration)
    {
        calibration.Grip = Enum.Parse<Grip>(Grip!, ignoreCase: true);
        calibration.RestX = RestX!.Value;
        calibration.RestY = RestY!.Value;
        calibration.RestZ = RestZ!.Value;
        calibration.HookG = HookG!.Value;
        calibration.YankG = YankG!.Value;
        calibration.RightG = RightG!.Value;
        calibration.LeftG = LeftG!.Value;
    }
}
