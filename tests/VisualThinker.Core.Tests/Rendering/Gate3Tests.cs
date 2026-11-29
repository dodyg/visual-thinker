using System.Text.Json;
using SkiaSharp;
using VisualThinker.Core.Files;
using VisualThinker.Core.Images;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Paths;
using VisualThinker.Core.Rendering;
using VisualThinker.Core.Tests.TestSupport;

namespace VisualThinker.Core.Tests.Rendering;

/// <summary>
/// Gate 3 (P3-08): runs the host over what <c>e2e/gate3.spec.ts</c> produced (frontend/test-results/gate3): a board with a
/// flowchart, a mind map, sticky notes and an image. Set <c>VT_GATE_DIR</c> to that folder (and optionally
/// <c>VT_GATE_OUT</c> for the PNGs). Without it the tests do nothing, so a normal <c>dotnet test</c> is unaffected.
/// </summary>
[Category("Gate")]
public class Gate3Tests : TempFolderTests
{
    private static string? GateDir => Environment.GetEnvironmentVariable("VT_GATE_DIR") is { Length: > 0 } d && Directory.Exists(d) ? d : null;

    private static string RepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "VisualThinker.slnx")))
        {
            dir = dir.Parent;
        }

        return dir?.FullName ?? throw new InvalidOperationException("repo root not found");
    }

    [Test]
    public async Task BoardJson_WithMapNotesAndImage_SavedAndReopenedByTheHost_IsByteEqual()
    {
        if (GateDir is not { } dir)
        {
            return;
        }

        var json = await File.ReadAllTextAsync(Path.Combine(dir, "board.json"));
        var store = new BoardFileStore(new AppPaths(PathIn("app")), new RecordingLog());
        var session = store.CreateSession();
        // The image the board references lives in its session; the host zips it with the JSON.
        using var doc = JsonDocument.Parse(json);
        foreach (var asset in doc.RootElement.GetProperty("assets").EnumerateArray())
        {
            await store.AddAssetAsync(session, asset.GetProperty("id").GetString()!, SolidPng(200, 100, new SKColor(0xCC, 0x33, 0x66)));
        }

        await store.SaveAsync(session, PathIn("gate.board"), json);
        var opened = await store.OpenAsync(PathIn("gate.board"));

        using (Assert.Multiple())
        {
            await Assert.That(opened.Json).IsEqualTo(json);
            await Assert.That(opened.AssetIds.Count).IsEqualTo(1);
        }
    }

    [Test]
    public async Task Exports_OfTheMixedBoard_RenderAtTheAnnouncedSizeWithEveryKindOfItem()
    {
        if (GateDir is not { } dir)
        {
            return;
        }

        var renderer = new PngRenderer(new FontRegistry(Path.Combine(RepoRoot(), "fonts")));
        var outDir = Environment.GetEnvironmentVariable("VT_GATE_OUT");
        var svgs = Directory.GetFiles(dir, "*.svg");
        await Assert.That(svgs.Length).IsEqualTo(2);

        foreach (var svgPath in svgs)
        {
            var name = Path.GetFileNameWithoutExtension(svgPath);
            using var meta = JsonDocument.Parse(await File.ReadAllTextAsync(Path.ChangeExtension(svgPath, ".json")));
            var w = meta.RootElement.GetProperty("w").GetInt32();
            var h = meta.RootElement.GetProperty("h").GetInt32();
            var scale = meta.RootElement.GetProperty("scale").GetInt32();

            var png = renderer.Render(await File.ReadAllTextAsync(svgPath), scale, "#FAFAF7");
            await Assert.That(PngInfo.TryReadSize(png, out var pw, out var ph)).IsTrue().Because(name);
            using var bmp = SKBitmap.Decode(png);

            using (Assert.Multiple())
            {
                await Assert.That(pw).IsEqualTo(w).Because(name);
                await Assert.That(ph).IsEqualTo(h).Because(name);
                await Assert.That(bmp.GetPixel(0, 0)).IsEqualTo(new SKColor(0xFA, 0xFA, 0xF7)).Because(name);
                // The image's own colour came through (the picture, embedded as a data URI, was decoded and drawn).
                await Assert.That(Has(bmp, new SKColor(0xCC, 0x33, 0x66), 0)).IsTrue().Because($"{name}: image pixels");
                // Mind map root (Slate Strong), sticky notes (Butter under the paper sheen) and the shapes' blue stroke.
                await Assert.That(Has(bmp, new SKColor(0x33, 0x41, 0x55), 2)).IsTrue().Because($"{name}: mind map root");
                await Assert.That(HasNear(bmp, new SKColor(0xFF, 0xF1, 0xA8), 24)).IsTrue().Because($"{name}: sticky notes");
                await Assert.That(HasNear(bmp, new SKColor(0x1D, 0x5F, 0xA8), 16)).IsTrue().Because($"{name}: flowchart strokes");
            }

            if (outDir is { Length: > 0 })
            {
                Directory.CreateDirectory(outDir);
                await File.WriteAllBytesAsync(Path.Combine(outDir, "gate3-" + name + ".png"), png);
            }
        }
    }

    private static byte[] SolidPng(int w, int h, SKColor color)
    {
        using var bitmap = new SKBitmap(w, h);
        bitmap.Erase(color);
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }

    private static bool Has(SKBitmap bmp, SKColor color, int tolerance) => HasNear(bmp, color, tolerance);

    /// <summary>True when some pixel is within <paramref name="tolerance"/> of the colour on every channel.</summary>
    private static bool HasNear(SKBitmap bmp, SKColor color, int tolerance)
    {
        for (var y = 0; y < bmp.Height; y++)
        {
            for (var x = 0; x < bmp.Width; x++)
            {
                var p = bmp.GetPixel(x, y);
                if (Math.Abs(p.Red - color.Red) <= tolerance && Math.Abs(p.Green - color.Green) <= tolerance && Math.Abs(p.Blue - color.Blue) <= tolerance)
                {
                    return true;
                }
            }
        }

        return false;
    }
}
