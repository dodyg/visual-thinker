using SkiaSharp;
using VisualThinker.Core.Images;
using VisualThinker.Core.Rendering;
using VisualThinker.Desktop.Rpc;
using VisualThinker.Desktop.Rpc.Dtos;

namespace VisualThinker.Desktop.Tests;

public class ExporterServiceTests : TempFolderTests
{
    private const string Svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"40\" height=\"20\"><rect width=\"40\" height=\"20\" fill=\"#336699\"/></svg>";

    private (ExporterService Service, FakeShell Shell, RecordingLog Log) Create()
    {
        var shell = new FakeShell();
        var log = new RecordingLog();
        var renderer = new PngRenderer(new FontRegistry(Path.Combine(Root, "no-fonts")));
        return (new ExporterService(renderer, shell, log), shell, log);
    }

    [Test]
    public async Task ExportPdf_TwoFrames_WritesTwoPages()
    {
        var (service, shell, _) = Create();
        shell.SaveTextAnswers.Enqueue(PathIn("slides"));
        var request = new ExportPdfRequest(Svg, [new(0, 0, 40, 20), new(10, 0, 20, 20)], "#FFFFFF", "Deck");
        var response = await service.ExportPdfAsync(request, BoardHarness.Context, default);
        await Assert.That(response.Status).IsEqualTo(Status.Ok);
        var bytes = await File.ReadAllBytesAsync(PathIn("slides.pdf"));
        var text = System.Text.Encoding.Latin1.GetString(bytes);
        using (Assert.Multiple())
        {
            await Assert.That(text.StartsWith("%PDF-", StringComparison.Ordinal)).IsTrue();
            await Assert.That(text.Contains("/Count 2", StringComparison.Ordinal)).IsTrue();
        }
    }

    [Test]
    public async Task ExportPdf_NoSlides_ReturnsError()
    {
        var (service, _, _) = Create();
        var response = await service.ExportPdfAsync(new(Svg, [], "#FFFFFF", "Deck"), BoardHarness.Context, default);
        await Assert.That(response.Status).IsEqualTo(Status.Error);
    }

    private static ExportPngRequest Request(string? svg = Svg, string? png = null, int w = 80, int h = 40, double scale = 2) =>
        new(svg, png, w, h, scale, "#FFFFFF", "My: board?");

    [Test]
    public async Task ExportPng_Svg_WritesPngWithMetadataAndSafeSuggestedName()
    {
        var (service, shell, _) = Create();
        var target = PathIn("out");
        shell.SavePngAnswers.Enqueue(target);

        var response = await service.ExportPngAsync(Request(), BoardHarness.Context, default);

        var bytes = await File.ReadAllBytesAsync(target + ".png");
        using (Assert.Multiple())
        {
            await Assert.That(response.Status).IsEqualTo(Status.Ok);
            await Assert.That(response.Path).IsEqualTo(target + ".png");
            await Assert.That(shell.SuggestedNames.Single()).IsEqualTo("My board");
            await Assert.That(PngInfo.TryReadSize(bytes, out var w, out var h)).IsTrue();
            await Assert.That(w).IsEqualTo(80);
            await Assert.That(h).IsEqualTo(40);
            await Assert.That(PngMetadata.ChunkTypes(bytes)[1]).IsEqualTo("tEXt");
        }
    }

    [Test]
    public async Task ExportSvg_WritesTheSvgVerbatimWithExtension()
    {
        var (service, shell, _) = Create();
        var target = PathIn("diagram");
        shell.SaveSvgAnswers.Enqueue(target);

        var response = await service.ExportSvgAsync(new ExportSvgRequest(Svg, "My: board?"), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(response.Status).IsEqualTo(Status.Ok);
            await Assert.That(response.Path).IsEqualTo(target + ".svg");
            await Assert.That(await File.ReadAllTextAsync(target + ".svg")).IsEqualTo(Svg);
            await Assert.That(shell.SuggestedNames.Single()).IsEqualTo("My board");
        }
    }

    [Test]
    public async Task ExportSvg_CanceledOrNotSvg_WritesNothing()
    {
        var (service, shell, _) = Create();

        var canceled = await service.ExportSvgAsync(new ExportSvgRequest(Svg, "x"), BoardHarness.Context, default);
        var notSvg = await service.ExportSvgAsync(new ExportSvgRequest("hello", "x"), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(canceled.Status).IsEqualTo(Status.Canceled);
            await Assert.That(notSvg.Status).IsEqualTo(Status.Error);
            await Assert.That(shell.SuggestedNames.Count).IsEqualTo(1);
        }
    }

    [Test]
    public async Task ExportText_WritesFileAndRejectsUnknownExtension()
    {
        var (service, shell, _) = Create();
        var target = PathIn("outline");
        shell.SaveTextAnswers.Enqueue(target);

        var ok = await service.ExportTextAsync(new ExportTextRequest("- a\n  - b\n", "Map", "md"), BoardHarness.Context, default);
        var bad = await service.ExportTextAsync(new ExportTextRequest("x", "Map", "exe"), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(ok.Path).IsEqualTo(target + ".md");
            await Assert.That(await File.ReadAllTextAsync(target + ".md")).IsEqualTo("- a\n  - b\n");
            await Assert.That(bad.Status).IsEqualTo(Status.Error);
        }
    }

    [Test]
    public async Task ImportText_ReturnsFileNameAndText_OrCanceled()
    {
        var (service, shell, _) = Create();
        var file = PathIn("in.mmd");
        await File.WriteAllTextAsync(file, "graph TD\nA-->B");
        shell.OpenTextAnswers.Enqueue(file);

        var ok = await service.ImportTextAsync(new ImportTextRequest(), BoardHarness.Context, default);
        var canceled = await service.ImportTextAsync(new ImportTextRequest(), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(ok.Status).IsEqualTo(Status.Ok);
            await Assert.That(ok.FileName).IsEqualTo("in.mmd");
            await Assert.That(ok.Text).IsEqualTo("graph TD\nA-->B");
            await Assert.That(canceled.Status).IsEqualTo(Status.Canceled);
        }
    }

    [Test]
    public async Task ExportPng_CanceledDialog_ReturnsCanceledAndWritesNothing()
    {
        var (service, _, _) = Create();

        var response = await service.ExportPngAsync(Request(), BoardHarness.Context, default);

        await Assert.That(response.Status).IsEqualTo(Status.Canceled);
    }

    [Test]
    public async Task ExportPng_FallbackPng_IsValidatedAndTagged()
    {
        var (service, shell, log) = Create();
        shell.SavePngAnswers.Enqueue(PathIn("fallback.png"));
        using var bmp = new SKBitmap(16, 8);
        bmp.Erase(SKColors.Orange);
        using var data = SKImage.FromBitmap(bmp).Encode(SKEncodedImageFormat.Png, 100);

        var response = await service.ExportPngAsync(Request(svg: null, png: Convert.ToBase64String(data.ToArray()), w: 16, h: 8, scale: 1), BoardHarness.Context, default);

        var bytes = await File.ReadAllBytesAsync(PathIn("fallback.png"));
        using (Assert.Multiple())
        {
            await Assert.That(response.Status).IsEqualTo(Status.Ok);
            await Assert.That(PngMetadata.ChunkTypes(bytes)).Contains("tEXt");
            await Assert.That(log.Entries.Any(e => e.Message.Contains("rendered by the page"))).IsTrue();
        }
    }

    [Test]
    public async Task ExportPng_FallbackIsNotAPng_ReturnsRenderFailed()
    {
        var (service, shell, _) = Create();
        shell.SavePngAnswers.Enqueue(PathIn("bad.png"));

        var response = await service.ExportPngAsync(Request(svg: null, png: Convert.ToBase64String(new byte[100])), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(response.Status).IsEqualTo(Status.Error);
            await Assert.That(response.Error!.Code).IsEqualTo(ExportException.RenderFailed);
            await Assert.That(File.Exists(PathIn("bad.png"))).IsFalse();
        }
    }

    [Test]
    [Arguments(16_385, 100, 2.0)]
    [Arguments(100, 0, 2.0)]
    public async Task ExportPng_SizeOutOfRange_ReturnsTooLargeWithoutShowingTheDialog(int w, int h, double scale)
    {
        var (service, shell, _) = Create();

        var response = await service.ExportPngAsync(Request(w: w, h: h, scale: scale), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(response.Error!.Code).IsEqualTo(ExportException.TooLarge);
            await Assert.That(shell.SuggestedNames).IsEmpty();
        }
    }

    [Test]
    public async Task ExportPng_BrokenSvg_ReturnsRenderFailedSoThePageCanFallBack()
    {
        var (service, shell, _) = Create();
        shell.SavePngAnswers.Enqueue(PathIn("x.png"));

        var response = await service.ExportPngAsync(Request(svg: "not svg"), BoardHarness.Context, default);

        await Assert.That(response.Error!.Code).IsEqualTo(ExportException.RenderFailed);
    }

    [Test]
    public async Task CopyPngToClipboard_Svg_WritesPngToClipboard()
    {
        var (service, shell, _) = Create();

        var response = await service.CopyPngToClipboardAsync(new CopyPngRequest(Svg, null, 80, 40, 2, "transparent"), default);

        using (Assert.Multiple())
        {
            await Assert.That(response.Status).IsEqualTo(Status.Ok);
            await Assert.That(shell.Clipboard.Count).IsEqualTo(1);
            await Assert.That(PngInfo.TryReadSize(shell.Clipboard[0], out var w, out _)).IsTrue();
            await Assert.That(w).IsEqualTo(80);
        }
    }

    [Test]
    public async Task CopyPngToClipboard_ClipboardFails_ReturnsError()
    {
        var (service, shell, _) = Create();
        shell.ClipboardSucceeds = false;

        var response = await service.CopyPngToClipboardAsync(new CopyPngRequest(Svg, null, 80, 40, 2, "#FFFFFF"), default);

        await Assert.That(response.Status).IsEqualTo(Status.Error);
    }
}
