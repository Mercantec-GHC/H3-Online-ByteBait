using ByteBait.Data.Entities;

namespace ByteBait.Api.Dtos;

// Response body for GET and PUT /api/account/calibration (S3.17, see docs/api-contract.md)
public record CalibrationDto(
    string Grip,
    double RestX,
    double RestY,
    double RestZ,
    double RightX,
    double RightY,
    double RightZ,
    double HookG,
    double YankG,
    double RightG,
    double LeftG,
    double SideUpG,
    DateTime CalibratedAt)
{
    public static CalibrationDto From(PlayerCalibration calibration) => new(
        calibration.Grip.ToString().ToLowerInvariant(),
        calibration.RestX,
        calibration.RestY,
        calibration.RestZ,
        calibration.RightX,
        calibration.RightY,
        calibration.RightZ,
        calibration.HookG,
        calibration.YankG,
        calibration.RightG,
        calibration.LeftG,
        calibration.SideUpG,
        calibration.CalibratedAt);
}
