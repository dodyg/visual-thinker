using SkiaSharp;
using VisualThinker.Core.Images;

namespace VisualThinker.Core.Tests.Images;

public class ImageImporterTests
{
    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    private static byte[] Encode(int width, int height, SKEncodedImageFormat format, SKColor color)
    {
        using var bitmap = new SKBitmap(width, height);
        bitmap.Erase(color);
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(format, 90);
        return data.ToArray();
    }

    [Test]
    public async Task Import_Jpeg_ReturnsAPngOfTheSameSize()
    {
        var jpeg = Encode(40, 30, SKEncodedImageFormat.Jpeg, SKColors.CornflowerBlue);

        var result = new ImageImporter().Import(jpeg);

        using (Assert.Multiple())
        {
            await Assert.That(result.Png.AsSpan(0, 8).ToArray()).IsEquivalentTo(PngSignature);
            await Assert.That(PngInfo.TryReadSize(result.Png, out var w, out var h)).IsTrue();
            await Assert.That(w).IsEqualTo(40);
            await Assert.That(h).IsEqualTo(30);
            await Assert.That(result.Width).IsEqualTo(40);
            await Assert.That(result.Height).IsEqualTo(30);
        }
    }

    [Test]
    public async Task Import_Png_IsReEncodedNotCopied()
    {
        var png = Encode(8, 8, SKEncodedImageFormat.Png, SKColors.Red);
        // Hidden trailing bytes after the PNG must not survive the re-encode.
        var withTrailer = png.Concat("<script>alert(1)</script>"u8.ToArray()).ToArray();

        var result = new ImageImporter().Import(withTrailer);

        await Assert.That(System.Text.Encoding.ASCII.GetString(result.Png).Contains("<script>")).IsFalse();
    }

    [Test]
    public async Task Import_PixelsAreKept()
    {
        var result = new ImageImporter().Import(Encode(4, 4, SKEncodedImageFormat.Png, new SKColor(10, 200, 30)));

        using var decoded = SKBitmap.Decode(result.Png);
        var pixel = decoded.GetPixel(2, 2);
        using (Assert.Multiple())
        {
            await Assert.That((int)pixel.Red).IsEqualTo(10);
            await Assert.That((int)pixel.Green).IsEqualTo(200);
            await Assert.That((int)pixel.Blue).IsEqualTo(30);
        }
    }

    [Test]
    public async Task Import_LongestSideAboveTheLimit_IsDownscaledKeepingTheAspectRatio()
    {
        var importer = new ImageImporter(new ImageLimits(MaxSide: 100));

        var result = importer.Import(Encode(400, 200, SKEncodedImageFormat.Png, SKColors.Green));

        using (Assert.Multiple())
        {
            await Assert.That(result.Width).IsEqualTo(100);
            await Assert.That(result.Height).IsEqualTo(50);
            await Assert.That(PngInfo.TryReadSize(result.Png, out var w, out var h)).IsTrue();
            await Assert.That(w).IsEqualTo(100);
            await Assert.That(h).IsEqualTo(50);
        }
    }

    [Test]
    public async Task Import_DefaultLimit_Downscales5000PixelsTo4096()
    {
        var result = new ImageImporter().Import(Encode(5000, 10, SKEncodedImageFormat.Png, SKColors.Black));

        using (Assert.Multiple())
        {
            await Assert.That(result.Width).IsEqualTo(4096);
            await Assert.That(result.Height).IsEqualTo(8);
        }
    }

    [Test]
    public async Task Import_ImageWithinTheLimit_IsNotResized()
    {
        var result = new ImageImporter(new ImageLimits(MaxSide: 100)).Import(Encode(100, 60, SKEncodedImageFormat.Png, SKColors.Black));

        using (Assert.Multiple())
        {
            await Assert.That(result.Width).IsEqualTo(100);
            await Assert.That(result.Height).IsEqualTo(60);
        }
    }

    [Test]
    public async Task Import_MalformedBytes_AreRefusedAsInvalid()
    {
        var ex = Assert.Throws<ImageImportException>(() => new ImageImporter().Import("this is not an image at all"u8));

        await Assert.That(ex.Code).IsEqualTo(ImageImportException.Invalid);
    }

    [Test]
    public async Task Import_TruncatedPng_IsRefusedWithoutCrashing()
    {
        var png = Encode(64, 64, SKEncodedImageFormat.Png, SKColors.Orange);
        var truncated = png.AsSpan(0, png.Length / 2).ToArray();

        var threw = false;
        try
        {
            new ImageImporter().Import(truncated);
        }
        catch (ImageImportException)
        {
            threw = true;
        }

        await Assert.That(threw).IsTrue();
    }

    [Test]
    public async Task Import_Empty_IsRefused()
    {
        var ex = Assert.Throws<ImageImportException>(() => new ImageImporter().Import([]));

        await Assert.That(ex.Code).IsEqualTo(ImageImportException.Invalid);
    }

    [Test]
    public async Task Import_InputOverTheByteLimit_IsRefusedAsTooLarge()
    {
        var png = Encode(50, 50, SKEncodedImageFormat.Png, SKColors.Black);
        var importer = new ImageImporter(new ImageLimits(MaxInputBytes: png.Length - 1));

        var ex = Assert.Throws<ImageImportException>(() => importer.Import(png));

        await Assert.That(ex.Code).IsEqualTo(ImageImportException.TooLarge);
    }

    [Test]
    public async Task Import_MorePixelsThanAllowed_IsRefusedFromTheHeader()
    {
        var png = Encode(100, 100, SKEncodedImageFormat.Png, SKColors.Black);
        var importer = new ImageImporter(new ImageLimits(MaxPixels: 9_999));

        var ex = Assert.Throws<ImageImportException>(() => importer.Import(png));

        await Assert.That(ex.Code).IsEqualTo(ImageImportException.TooLarge);
    }
}
