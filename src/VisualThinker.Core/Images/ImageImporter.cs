using SkiaSharp;

namespace VisualThinker.Core.Images;

/// <summary>Why an image was refused.</summary>
public sealed class ImageImportException(string code, string message) : Exception(message)
{
    /// <summary>The input is not an image we can decode.</summary>
    public const string Invalid = "image:invalid";

    /// <summary>The input is larger than the limits allow.</summary>
    public const string TooLarge = "image:too_large";

    public string Code { get; } = code;
}

/// <summary>Limits applied to imported images. Defaults follow the plan: 50 MB input, 100 MP, 4,096 px longest side.</summary>
public sealed record ImageLimits(long MaxInputBytes = 50L * 1024 * 1024, long MaxPixels = 100_000_000, int MaxSide = 4096);

/// <summary>An imported image: PNG bytes (always re-encoded) and their size.</summary>
public sealed record ImportedImage(byte[] Png, int Width, int Height);

/// <summary>
/// Turns whatever image bytes arrive (a pasted or dropped file) into a clean PNG: decodes with Skia, refuses oversized
/// input, downscales so the longest side is at most <see cref="ImageLimits.MaxSide"/>, and re-encodes. The original
/// bytes are never stored, so metadata and any trailing or hidden content in the file never reach a board file
/// (spec section 12, Security).
/// </summary>
public sealed class ImageImporter(ImageLimits? limits = null)
{
    private readonly ImageLimits limit = limits ?? new ImageLimits();

    public ImportedImage Import(ReadOnlySpan<byte> data)
    {
        if (data.Length == 0)
        {
            throw new ImageImportException(ImageImportException.Invalid, "The image is empty.");
        }

        if (data.Length > limit.MaxInputBytes)
        {
            throw new ImageImportException(ImageImportException.TooLarge, "The image file is too large.");
        }

        // The header is read first, so a decompression bomb is refused before any pixels are allocated.
        using var codec = SKCodec.Create(SKData.CreateCopy(data));
        if (codec is null)
        {
            throw new ImageImportException(ImageImportException.Invalid, "The file is not a supported image.");
        }

        var info = codec.Info;
        if (info.Width <= 0 || info.Height <= 0)
        {
            throw new ImageImportException(ImageImportException.Invalid, "The image has no size.");
        }

        if ((long)info.Width * info.Height > limit.MaxPixels)
        {
            throw new ImageImportException(ImageImportException.TooLarge, "The image has too many pixels.");
        }

        // Decode fully: a truncated file would otherwise come back as a half-drawn image.
        using var bitmap = new SKBitmap(new SKImageInfo(info.Width, info.Height, SKColorType.Rgba8888, SKAlphaType.Premul));
        if (codec.GetPixels(bitmap.Info, bitmap.GetPixels()) != SKCodecResult.Success)
        {
            throw new ImageImportException(ImageImportException.Invalid, "The image could not be decoded.");
        }

        var longest = Math.Max(bitmap.Width, bitmap.Height);
        SKBitmap? scaled = null;
        try
        {
            var source = bitmap;
            if (longest > limit.MaxSide)
            {
                var ratio = (double)limit.MaxSide / longest;
                var w = Math.Max(1, (int)Math.Round(bitmap.Width * ratio));
                var h = Math.Max(1, (int)Math.Round(bitmap.Height * ratio));
                scaled = bitmap.Resize(new SKImageInfo(w, h, SKColorType.Rgba8888, SKAlphaType.Premul), new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
                source = scaled ?? throw new ImageImportException(ImageImportException.Invalid, "The image could not be resized.");
            }

            using var image = SKImage.FromBitmap(source);
            using var encoded = image.Encode(SKEncodedImageFormat.Png, 100);
            if (encoded is null)
            {
                throw new ImageImportException(ImageImportException.Invalid, "The image could not be encoded.");
            }

            return new ImportedImage(encoded.ToArray(), source.Width, source.Height);
        }
        finally
        {
            scaled?.Dispose();
        }
    }
}
