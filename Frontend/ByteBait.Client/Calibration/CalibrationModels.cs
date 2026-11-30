// The player's Oplà calibration (S3.17). The same JSON as GET/PUT /api/account/calibration (docs/api-contract.md).
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ByteBait.Client.Calibration;

// Every motion is how far it typically goes up, to the side (+ = right) and forward/back, in g
public sealed record PlayerCalibration(
    string Grip,
    double RestX, double RestY, double RestZ,
    double RightX, double RightY, double RightZ,
    double HookUpG, double HookSideG, double HookFwdG,
    double YankUpG, double YankSideG, double YankFwdG,
    double RightUpG, double RightSideG, double RightFwdG,
    double LeftUpG, double LeftSideG, double LeftFwdG);

// One measurement from the Oplà, in milli-g as it was sent (docs/protocol.md section 11)
public sealed record RestMeasurement(int X, int Y, int Z);

// Up = the highest upward acceleration, H = the first push across "up" (sensor axes)
public sealed record MoveMeasurement(int Up, int Hx, int Hy, int Hz);

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web)]
[JsonSerializable(typeof(PlayerCalibration))]
internal partial class CalibrationJsonContext : JsonSerializerContext { }
