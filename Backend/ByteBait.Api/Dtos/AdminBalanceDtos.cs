using System.ComponentModel.DataAnnotations;

namespace ByteBait.Api.Dtos;

// Equipment and levels in the admin panel's Balance page (S3.7, see docs/api-contract.md, "Admin")

public record AdminEquipmentDto(int Id, string Type, string Name, int Price, uint Version);

// Request body for PUT /api/admin/equipment/{id}. Only the price: power belongs to the hub and the game logic.
public class SaveEquipmentPriceDto
{
    [Required]
    [Range(0, 100_000, ErrorMessage = "Price must be between 0 and 100000.")]
    public int? Price { get; set; }

    [Required]
    public uint? Version { get; set; }
}

public record AdminLevelDto(int Id, int LaneId, int LaneNumber, string LaneName, int Number, int RequiredFish, uint Version);

// Request body for PUT /api/admin/levels/{id}
public class SaveLevelDto
{
    [Required]
    [Range(1, 1000, ErrorMessage = "Required fish must be between 1 and 1000.")]
    public int? RequiredFish { get; set; }

    [Required]
    public uint? Version { get; set; }
}
