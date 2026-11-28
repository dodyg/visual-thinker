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
/// Gate 1 (P1-15): runs the host over what the Playwright gate spec produced (frontend/test-results/gate1). Set
/// <c>VT_GATE_DIR</c> to that folder (and optionally <c>VT_GATE_OUT</c> to a folder for the PNGs). Without it the
/// tests do nothing, so a normal <c>dotnet test</c> is unaffected.
/// </summary>
[Category("Gate")]
public class Gate1Tests : TempFolderTests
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
    public async Task BoardJson_SavedAndReopenedByTheHost_IsByteEqual()
    {
        if (GateDir is not { } dir)
        {
            return;
        }

        var json = await File.ReadAllTextAsync(Path.Combine(dir, "board.json"));
        var paths = new AppPaths(PathIn("app"));
        var store = new BoardFileStore(paths, new RecordingLog());
        var file = PathIn("gate.board");

        await store.SaveAsync(store.CreateSession(), file, json);
        var opened = await store.OpenAsync(file);
        await store.SaveAsync(opened.BoardId, PathIn("again.board"), opened.Json);
        var again = await store.OpenAsync(PathIn("again.board"));

        using (Assert.Multiple())
        {
            await Assert.That(opened.Json).IsEqualTo(json);
            await Assert.That(again.Json).IsEqualTo(json);
        }
    }

    [Test]
    public async Task Exports_AllEightCombinations_RenderAtTheAnnouncedSize()
    {
        if (GateDir is not { } dir)
        {
            return;
        }

        var renderer = new PngRenderer(new FontRegistry(Path.Combine(RepoRoot(), "fonts")));
        var outDir = Environment.GetEnvironmentVariable("VT_GATE_OUT");
        var svgs = Directory.GetFiles(dir, "*.svg");
        await Assert.That(svgs.Length).IsEqualTo(8);

        foreach (var svgPath in svgs)
        {
            var name = Path.GetFileNameWithoutExtension(svgPath);
            using var meta = JsonDocument.Parse(await File.ReadAllTextAsync(Path.ChangeExtension(svgPath, ".json")));
            var w = meta.RootElement.GetProperty("w").GetInt32();
            var h = meta.RootElement.GetProperty("h").GetInt32();
            var scale = meta.RootElement.GetProperty("scale").GetInt32();
            var transparent = meta.RootElement.GetProperty("bg").GetString() == "transparent";

            var png = renderer.Render(await File.ReadAllTextAsync(svgPath), scale, transparent ? "transparent" : "#FAFAF7");
            png = PngMetadata.AddSoftware(png, "VisualThinker 1.0.0");

            await Assert.That(PngInfo.TryReadSize(png, out var pw, out var ph)).IsTrue().Because(name);
            using var bmp = SKBitmap.Decode(png);
            using (Assert.Multiple())
            {
                await Assert.That(pw).IsEqualTo(w).Because(name);
                await Assert.That(ph).IsEqualTo(h).Because(name);
                // The corner is padding: transparent when asked, otherwise the canvas colour.
                await Assert.That(bmp.GetPixel(0, 0).Alpha).IsEqualTo(transparent ? (byte)0 : (byte)255).Because(name);
                if (!transparent)
                {
                    await Assert.That(bmp.GetPixel(0, 0)).IsEqualTo(new SKColor(0xFA, 0xFA, 0xF7)).Because(name);
                }
            }

            if (outDir is { Length: > 0 })
            {
                Directory.CreateDirectory(outDir);
                await File.WriteAllBytesAsync(Path.Combine(outDir, name + ".png"), png);
            }
        }
    }
}
