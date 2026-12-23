using System.Diagnostics;
using System.Globalization;
using System.Text;
using SkiaSharp;
using VisualThinker.Core.Images;
using VisualThinker.Core.Rendering;

namespace VisualThinker.Core.Tests.Rendering;

public class PngRendererTests
{
    private static readonly Lazy<PngRenderer> Shared = new(() => new PngRenderer(new FontRegistry(Path.Combine(RepoRoot(), "fonts"))));

    private static string RepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "VisualThinker.slnx")))
        {
            dir = dir.Parent;
        }

        return dir?.FullName ?? throw new InvalidOperationException("repo root not found");
    }

    private static string GoldenPath(string file) => Path.Combine(AppContext.BaseDirectory, "Golden", file);

    [Test]
    [Category("Golden")]
    [Arguments("shapes")]
    [Arguments("text")]
    [Arguments("mixed")]
    [Arguments("board")]
    [Arguments("connectors")]
    public async Task Render_Fixture_MatchesGolden(string name)
    {
        var svg = await File.ReadAllTextAsync(GoldenPath(name + ".svg"));
        var actual = Shared.Value.Render(svg, 2f, "#FFFFFF");
        var baselinePath = GoldenPath(name + ".png");
        var outDir = Path.Combine(AppContext.BaseDirectory, "GoldenOutput");
        Directory.CreateDirectory(outDir);
        var actualPath = Path.Combine(outDir, name + ".actual.png");
        await File.WriteAllBytesAsync(actualPath, actual);

        await Assert.That(File.Exists(baselinePath)).IsTrue().Because($"no baseline; review {actualPath} and copy it to tests/VisualThinker.Core.Tests/Golden/{name}.png");

        using var expectedBmp = SKBitmap.Decode(baselinePath);
        using var actualBmp = SKBitmap.Decode(actual);
        await Assert.That(actualBmp.Width).IsEqualTo(expectedBmp.Width);
        await Assert.That(actualBmp.Height).IsEqualTo(expectedBmp.Height);

        var different = 0;
        using var diff = new SKBitmap(actualBmp.Width, actualBmp.Height);
        for (var y = 0; y < actualBmp.Height; y++)
        {
            for (var x = 0; x < actualBmp.Width; x++)
            {
                var a = actualBmp.GetPixel(x, y);
                var e = expectedBmp.GetPixel(x, y);
                var off = Math.Abs(a.Red - e.Red) > 1 || Math.Abs(a.Green - e.Green) > 1 || Math.Abs(a.Blue - e.Blue) > 1 || Math.Abs(a.Alpha - e.Alpha) > 1;
                if (off)
                {
                    different++;
                }

                diff.SetPixel(x, y, off ? SKColors.Red : SKColors.White);
            }
        }

        var share = (double)different / (actualBmp.Width * actualBmp.Height);
        if (share > 0.005)
        {
            var diffPath = Path.Combine(outDir, name + ".diff.png");
            using var data = SKImage.FromBitmap(diff).Encode(SKEncodedImageFormat.Png, 100);
            await File.WriteAllBytesAsync(diffPath, data.ToArray());
            Console.WriteLine($"{name}: {share:P2} of pixels differ; see {actualPath} and {diffPath}");
        }

        await Assert.That(share).IsLessThanOrEqualTo(0.005);
    }

    [Test]
    public async Task Render_Svg_ProducesPngOfScaledSize()
    {
        var svg = await File.ReadAllTextAsync(GoldenPath("shapes.svg"));
        var png = Shared.Value.Render(svg, 3f, "transparent");

        await Assert.That(PngInfo.TryReadSize(png, out var w, out var h)).IsTrue();
        using (Assert.Multiple())
        {
            await Assert.That(w).IsEqualTo(1440);
            await Assert.That(h).IsEqualTo(780);
        }
    }

    [Test]
    public async Task Render_TransparentBackground_KeepsAlpha()
    {
        const string svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"20\" height=\"20\"><rect x=\"10\" y=\"10\" width=\"10\" height=\"10\" fill=\"#FF0000\"/></svg>";
        using var bmp = SKBitmap.Decode(Shared.Value.Render(svg, 1f, "transparent"));

        using (Assert.Multiple())
        {
            await Assert.That(bmp.GetPixel(2, 2).Alpha).IsEqualTo((byte)0);
            await Assert.That(bmp.GetPixel(15, 15)).IsEqualTo(new SKColor(255, 0, 0));
        }
    }

    [Test]
    [Arguments(SKEncodedImageFormat.Png, "png")]
    [Arguments(SKEncodedImageFormat.Jpeg, "jpeg")]
    public async Task Render_BitmapBackgroundImage_DrawsItCoveringTheCanvas(SKEncodedImageFormat format, string mime)
    {
        // The board's background picture is embedded as a bitmap data URI, as toSvg writes it (href and xlink:href).
        using var source = new SKBitmap(100, 50);
        using (var canvas = new SKCanvas(source))
        {
            canvas.Clear(SKColors.Blue);
            using var red = new SKPaint { Color = SKColors.Red };
            canvas.DrawRect(0, 0, 50, 50, red);
        }

        using var encoded = SKImage.FromBitmap(source).Encode(format, 100);
        var uri = $"data:image/{mime};base64,{Convert.ToBase64String(encoded.ToArray())}";
        var svg = $"<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"100\" height=\"100\" viewBox=\"0 0 100 100\">" +
            $"<rect width=\"100\" height=\"100\" fill=\"#FFFFFF\"/>" +
            $"<image x=\"0\" y=\"0\" width=\"100\" height=\"100\" preserveAspectRatio=\"xMidYMid slice\" href=\"{uri}\" xlink:href=\"{uri}\"/></svg>";

        using var bmp = SKBitmap.Decode(Shared.Value.Render(svg, 1f, "#FFFFFF"));
        var left = bmp.GetPixel(10, 50);
        var right = bmp.GetPixel(90, 50);

        using (Assert.Multiple())
        {
            await Assert.That(left.Red).IsGreaterThan((byte)200);
            await Assert.That(left.Blue).IsLessThan((byte)60);
            await Assert.That(right.Blue).IsGreaterThan((byte)200);
            await Assert.That(right.Red).IsLessThan((byte)60);
        }
    }

    [Test]
    public async Task Render_SolidBackground_FillsIt()
    {
        const string svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"10\" height=\"10\"></svg>";
        using var bmp = SKBitmap.Decode(Shared.Value.Render(svg, 1f, "#102030"));

        await Assert.That(bmp.GetPixel(5, 5)).IsEqualTo(new SKColor(0x10, 0x20, 0x30));
    }

    [Test]
    public async Task Render_TooLarge_ThrowsTooLarge()
    {
        const string svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"9000\" height=\"100\"></svg>";

        var ex = Assert.Throws<ExportException>(() => Shared.Value.Render(svg, 2f, null));
        await Assert.That(ex.Code).IsEqualTo(ExportException.TooLarge);
    }

    [Test]
    public async Task Render_GarbageSvg_ThrowsRenderFailed()
    {
        var ex = Assert.Throws<ExportException>(() => Shared.Value.Render("this is not svg", 1f, null));
        await Assert.That(ex.Code).IsEqualTo(ExportException.RenderFailed);
    }

    [Test]
    public async Task PngMetadata_AddSoftware_InsertsOneTextChunkAndStillDecodes()
    {
        const string svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"8\" height=\"8\"><rect width=\"8\" height=\"8\" fill=\"#00FF00\"/></svg>";
        var plain = Shared.Value.Render(svg, 1f, null);
        var tagged = PngMetadata.AddSoftware(plain, "VisualThinker 1.0.0");

        var types = PngMetadata.ChunkTypes(tagged);
        using var bmp = SKBitmap.Decode(tagged);
        using (Assert.Multiple())
        {
            await Assert.That(types[0]).IsEqualTo("IHDR");
            await Assert.That(types[1]).IsEqualTo("tEXt");
            await Assert.That(types.Count(t => t == "tEXt")).IsEqualTo(1);
            await Assert.That(types.Contains("tIME")).IsFalse();
            await Assert.That(bmp).IsNotNull();
            await Assert.That(bmp.GetPixel(4, 4)).IsEqualTo(new SKColor(0, 255, 0));
            await Assert.That(Encoding.Latin1.GetString(tagged)).Contains("Software\0VisualThinker 1.0.0");
        }
    }

    [Test]
    public async Task PngMetadata_Crc32_MatchesKnownValue()
    {
        // The standard CRC-32 check value for "123456789".
        await Assert.That(PngMetadata.Crc32("123456789"u8)).IsEqualTo(0xCBF43926u);
    }

    [Test]
    public async Task PngMetadata_NotAPng_Throws()
    {
        var ex = Assert.Throws<ExportException>(() => PngMetadata.AddSoftware(new byte[64], "x"));
        await Assert.That(ex.Code).IsEqualTo(ExportException.RenderFailed);
    }

    [Test]
    [Category("Perf")]
    [NotInParallel("perf")]
    public async Task Render_FiveHundredElementsAt2x_IsFast()
    {
        var sb = new StringBuilder("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"2000\" height=\"1000\"><rect width=\"2000\" height=\"1000\" fill=\"#fff\"/>");
        for (var i = 0; i < 500; i++)
        {
            var x = i % 25 * 80;
            var y = i / 25 * 50;
            sb.Append(CultureInfo.InvariantCulture, $"<rect x=\"{x}\" y=\"{y}\" width=\"70\" height=\"40\" rx=\"6\" fill=\"#E1F0FB\" stroke=\"#1F6FA8\"/>");
            sb.Append(CultureInfo.InvariantCulture, $"<text x=\"{x + 6}\" y=\"{y + 24}\" font-family=\"Inter\" font-size=\"12\">Item {i}</text>");
        }

        sb.Append("</svg>");
        var svg = sb.ToString();
        _ = Shared.Value.Render("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"10\" height=\"10\"/>", 1f, null); // warm-up

        var sw = Stopwatch.StartNew();
        var png = Shared.Value.Render(svg, 2f, "#FFFFFF");
        sw.Stop();
        Console.WriteLine($"500 elements at 2x: {sw.ElapsedMilliseconds} ms");

        using (Assert.Multiple())
        {
            await Assert.That(PngInfo.TryReadSize(png, out var w, out _)).IsTrue();
            await Assert.That(w).IsEqualTo(4000);
            await Assert.That(sw.ElapsedMilliseconds).IsLessThan(6000);
        }
    }
}
