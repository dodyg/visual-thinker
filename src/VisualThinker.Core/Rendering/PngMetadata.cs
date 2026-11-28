using System.Buffers.Binary;
using System.Text;

namespace VisualThinker.Core.Rendering;

/// <summary>The PNG carries no hidden metadata except the application name and version (spec section 11).</summary>
public static class PngMetadata
{
    private static ReadOnlySpan<byte> Signature => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    // The IHDR chunk is always first: 8 byte signature + 4 length + 4 type + 13 data + 4 crc.
    private const int AfterIhdr = 33;

    private static readonly uint[] Table = BuildTable();

    /// <summary>Returns a copy of the PNG with one <c>tEXt</c> chunk (<c>Software</c>) right after IHDR.</summary>
    public static byte[] AddSoftware(ReadOnlySpan<byte> png, string software)
    {
        if (png.Length < AfterIhdr || !png[..8].SequenceEqual(Signature) || !png.Slice(12, 4).SequenceEqual("IHDR"u8))
        {
            throw new ExportException(ExportException.RenderFailed, "The image is not a valid PNG.");
        }

        var data = Encoding.Latin1.GetBytes("Software\0" + software);
        var chunk = new byte[12 + data.Length];
        BinaryPrimitives.WriteUInt32BigEndian(chunk, (uint)data.Length);
        "tEXt"u8.CopyTo(chunk.AsSpan(4));
        data.CopyTo(chunk.AsSpan(8));
        BinaryPrimitives.WriteUInt32BigEndian(chunk.AsSpan(8 + data.Length), Crc32(chunk.AsSpan(4, 4 + data.Length)));

        var result = new byte[png.Length + chunk.Length];
        png[..AfterIhdr].CopyTo(result);
        chunk.CopyTo(result.AsSpan(AfterIhdr));
        png[AfterIhdr..].CopyTo(result.AsSpan(AfterIhdr + chunk.Length));
        return result;
    }

    /// <summary>The type names of every chunk, in order (used by tests and to check the file shape).</summary>
    public static IReadOnlyList<string> ChunkTypes(ReadOnlySpan<byte> png)
    {
        var types = new List<string>();
        var pos = 8;
        while (pos + 12 <= png.Length)
        {
            var length = (int)BinaryPrimitives.ReadUInt32BigEndian(png.Slice(pos, 4));
            types.Add(Encoding.ASCII.GetString(png.Slice(pos + 4, 4)));
            pos += 12 + length;
        }

        return types;
    }

    public static uint Crc32(ReadOnlySpan<byte> bytes)
    {
        var crc = 0xFFFFFFFFu;
        foreach (var b in bytes)
        {
            crc = Table[(crc ^ b) & 0xFF] ^ (crc >> 8);
        }

        return crc ^ 0xFFFFFFFFu;
    }

    private static uint[] BuildTable()
    {
        var table = new uint[256];
        for (uint n = 0; n < 256; n++)
        {
            var c = n;
            for (var k = 0; k < 8; k++)
            {
                c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
            }

            table[n] = c;
        }

        return table;
    }
}
