using ByteBait.Data.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ByteBait.Data.Configurations;

public class PlayerCalibrationConfiguration : IEntityTypeConfiguration<PlayerCalibration>
{
    public void Configure(EntityTypeBuilder<PlayerCalibration> builder)
    {
        builder.ToTable("player_calibrations", table =>
        {
            table.HasCheckConstraint("ck_player_calibrations_grip", LowercaseEnum.Check<Grip>("grip"));
            // "Right" goes to the right and "left" to the left, or the two can't be told apart
            table.HasCheckConstraint("ck_player_calibrations_sides", "right_side_g > 0 AND left_side_g < 0");
        });

        // One calibration per player. Calibrating again replaces it.
        builder.HasKey(c => c.PlayerId);

        builder.Property(c => c.Grip).HasLowercaseConversion();

        builder.Property(c => c.CalibratedAt)
            .HasDefaultValueSql("now()");

        builder.HasOne(c => c.Player)
            .WithOne(p => p.Calibration)
            .HasForeignKey<PlayerCalibration>(c => c.PlayerId)
            .HasConstraintName("fk_player_calibrations_players_player_id")
            .OnDelete(DeleteBehavior.Cascade);
    }
}
