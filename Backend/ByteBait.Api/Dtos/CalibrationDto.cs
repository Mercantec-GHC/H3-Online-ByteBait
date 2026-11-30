using ByteBait.Data.Entities;

namespace ByteBait.Api.Dtos;

// Response body for GET and PUT /api/account/calibration (S3.17, see docs/api-contract.md)
public record CalibrationDto(
    string Grip,
    double RestX, double RestY, double RestZ,
    double RightX, double RightY, double RightZ,
    double HookUpG, double HookSideG, double HookFwdG,
    double YankUpG, double YankSideG, double YankFwdG,
    double RightUpG, double RightSideG, double RightFwdG,
    double LeftUpG, double LeftSideG, double LeftFwdG,
    DateTime CalibratedAt)
{
    public static CalibrationDto From(PlayerCalibration c) => new(
        c.Grip.ToString().ToLowerInvariant(),
        c.RestX, c.RestY, c.RestZ,
        c.RightX, c.RightY, c.RightZ,
        c.HookUpG, c.HookSideG, c.HookFwdG,
        c.YankUpG, c.YankSideG, c.YankFwdG,
        c.RightUpG, c.RightSideG, c.RightFwdG,
        c.LeftUpG, c.LeftSideG, c.LeftFwdG,
        c.CalibratedAt);
}
