using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace ByteBait.Api.Opla;

// The token the player's Oplà sends when it connects over WiFi (S3.9, BESLUTNING Bjarke).
// The player makes it in the game and puts it in arduino_secrets.h. Only the SHA-256 hash is saved,
// so the token can't be read from the database. A plain hash is enough: the token is 192 random bits,
// not a password a person chose, so it can't be guessed from the hash.
public static class OplaTokens
{
    // 24 random bytes are 32 characters in base64url (A-Z, a-z, 0-9, - and _)
    public const int Length = 32;

    public static string Create() => Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(24));

    public static string Hash(string token) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    // Checked before hashing, so junk from the network never reaches the database query
    public static bool LooksValid(string? token) =>
        token is { Length: Length } && token.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_');
}
