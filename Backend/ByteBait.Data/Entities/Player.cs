using Microsoft.AspNetCore.Identity;

namespace ByteBait.Data.Entities;

// A player account. Identity takes care of the username, the hashed password and lockout,
// the properties here are what the game adds.
public class Player : IdentityUser<Guid>
{
    public int Money { get; set; }

    // Set when the player shares the aquarium, used in the link others can open
    public string? AquariumShareCode { get; set; }

    // SHA-256 (hex) of the token the player's Oplà uses on WiFi (S3.9). The token itself is only shown once.
    public string? OplaTokenHash { get; set; }

    // When the token was made, UTC. Null when the player has no token.
    public DateTime? OplaTokenCreatedAt { get; set; }

    // Set by the database, UTC
    public DateTime CreatedAt { get; set; }

    public List<PlayerEquipment> Equipment { get; } = [];

    public List<Cast> Casts { get; } = [];

    // Null until the player has calibrated the Oplà the first time (S3.17)
    public PlayerCalibration? Calibration { get; set; }
}
