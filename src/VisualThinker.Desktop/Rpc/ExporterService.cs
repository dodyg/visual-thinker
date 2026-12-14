using NeoAstra.Rpc;
using VisualThinker.Core;
using VisualThinker.Core.Files;
using VisualThinker.Core.Images;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Rendering;
using VisualThinker.Desktop.Composition;
using VisualThinker.Desktop.Rpc.Dtos;

namespace VisualThinker.Desktop.Rpc;

/// <summary>Turns the page's SVG (or, as a fallback, its own PNG) into a file or a clipboard image.</summary>
[NeoRpcService("exporter", Version = 1)]
public sealed class ExporterService(PngRenderer renderer, IDesktopShell shell, ILog log)
{
    private const int MaxSvgChars = 64 * 1024 * 1024;
    private const int MaxFallbackBase64Chars = 256 * 1024 * 1024;
    private const string SoftwareText = ProductInfo.Name + " 1.0.0";

    [NeoRpcMethod("exportPng")]
    public async ValueTask<ExportResponse> ExportPngAsync(ExportPngRequest request, NeoRpcContext context, CancellationToken cancellationToken)
    {
        try
        {
            Validate(request.WidthPx, request.HeightPx, request.Scale);
            var path = await shell.PickSavePngAsync(context, SafeName(request.SuggestedName), cancellationToken).ConfigureAwait(false);
            if (path is null)
            {
                return new ExportResponse(Status.Canceled, null, null);
            }

            if (!path.EndsWith(".png", StringComparison.OrdinalIgnoreCase))
            {
                path += ".png";
            }

            var raw = await ProducePngAsync(request.Svg, request.PngBase64, request.Scale, request.Background, cancellationToken).ConfigureAwait(false);
            var png = PngMetadata.AddSoftware(raw, SoftwareText);
            await AtomicFile.WriteAsync(path, stream => stream.WriteAsync(png, cancellationToken).AsTask(), cancellationToken).ConfigureAwait(false);
            return new ExportResponse(Status.Ok, path, null);
        }
        catch (Exception ex) when (RpcErrors.Map(ex) is { } error)
        {
            log.Write(LogLevel.Warning, $"PNG export failed: {error.Code}");
            return new ExportResponse(Status.Error, null, error);
        }
    }

    [NeoRpcMethod("exportSvg")]
    public async ValueTask<ExportResponse> ExportSvgAsync(ExportSvgRequest request, NeoRpcContext context, CancellationToken cancellationToken)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(request.Svg) || !request.Svg.Contains("<svg", StringComparison.Ordinal))
            {
                throw new ExportException(ExportException.RenderFailed, "There is nothing to export.");
            }

            if (request.Svg.Length > MaxSvgChars)
            {
                throw new ExportException(ExportException.TooLarge, "The drawing is too large to export.");
            }

            var path = await shell.PickSaveSvgAsync(context, SafeName(request.SuggestedName), cancellationToken).ConfigureAwait(false);
            if (path is null)
            {
                return new ExportResponse(Status.Canceled, null, null);
            }

            if (!path.EndsWith(".svg", StringComparison.OrdinalIgnoreCase))
            {
                path += ".svg";
            }

            var bytes = new System.Text.UTF8Encoding(false).GetBytes(request.Svg);
            await AtomicFile.WriteAsync(path, stream => stream.WriteAsync(bytes, cancellationToken).AsTask(), cancellationToken).ConfigureAwait(false);
            return new ExportResponse(Status.Ok, path, null);
        }
        catch (Exception ex) when (RpcErrors.Map(ex) is { } error)
        {
            log.Write(LogLevel.Warning, $"SVG export failed: {error.Code}");
            return new ExportResponse(Status.Error, null, error);
        }
    }

    [NeoRpcMethod("exportPdf")]
    public async ValueTask<ExportResponse> ExportPdfAsync(ExportPdfRequest request, NeoRpcContext context, CancellationToken cancellationToken)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(request.Svg) || request.Frames is not { Length: > 0 })
                throw new ExportException(ExportException.RenderFailed, "There are no slides to export.");
            if (request.Svg.Length > MaxSvgChars || request.Frames.Length > 2000)
                throw new ExportException(ExportException.TooLarge, "The presentation is too large to export.");

            var frames = request.Frames.Select(f => new SkiaSharp.SKRect((float)f.X, (float)f.Y,
                (float)(f.X + f.W), (float)(f.Y + f.H))).ToArray();
            var path = await shell.PickSaveTextAsync(context, SafeName(request.SuggestedName), "pdf", cancellationToken).ConfigureAwait(false);
            if (path is null) return new ExportResponse(Status.Canceled, null, null);
            if (!path.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase)) path += ".pdf";
            await AtomicFile.WriteAsync(path, stream => Task.Run(() =>
                renderer.WriteSlides(stream, request.Svg, frames, request.Background, cancellationToken), cancellationToken),
                cancellationToken).ConfigureAwait(false);
            return new ExportResponse(Status.Ok, path, null);
        }
        catch (Exception ex) when (RpcErrors.Map(ex) is { } error)
        {
            log.Write(LogLevel.Warning, $"PDF export failed: {error.Code}");
            return new ExportResponse(Status.Error, null, error);
        }
    }

    private static readonly string[] TextExtensions = ["md", "opml", "mm", "txt", "html"];
    private const long MaxImportBytes = 8 * 1024 * 1024;

    [NeoRpcMethod("exportText")]
    public async ValueTask<ExportResponse> ExportTextAsync(ExportTextRequest request, NeoRpcContext context, CancellationToken cancellationToken)
    {
        try
        {
            if (!TextExtensions.Contains(request.Extension, StringComparer.Ordinal))
            {
                throw new ExportException(ExportException.RenderFailed, "That file type is not supported.");
            }

            if (request.Content.Length > MaxSvgChars)
            {
                throw new ExportException(ExportException.TooLarge, "The drawing is too large to export.");
            }

            var path = await shell.PickSaveTextAsync(context, SafeName(request.SuggestedName), request.Extension, cancellationToken).ConfigureAwait(false);
            if (path is null)
            {
                return new ExportResponse(Status.Canceled, null, null);
            }

            if (!path.EndsWith("." + request.Extension, StringComparison.OrdinalIgnoreCase))
            {
                path += "." + request.Extension;
            }

            var bytes = new System.Text.UTF8Encoding(false).GetBytes(request.Content);
            await AtomicFile.WriteAsync(path, stream => stream.WriteAsync(bytes, cancellationToken).AsTask(), cancellationToken).ConfigureAwait(false);
            return new ExportResponse(Status.Ok, path, null);
        }
        catch (Exception ex) when (RpcErrors.Map(ex) is { } error)
        {
            log.Write(LogLevel.Warning, $"Text export failed: {error.Code}");
            return new ExportResponse(Status.Error, null, error);
        }
    }

    [NeoRpcMethod("importText")]
    public async ValueTask<ImportTextResponse> ImportTextAsync(ImportTextRequest request, NeoRpcContext context, CancellationToken cancellationToken)
    {
        try
        {
            var path = await shell.PickOpenTextAsync(context, cancellationToken).ConfigureAwait(false);
            if (path is null)
            {
                return new ImportTextResponse(Status.Canceled, null, null, null);
            }

            if (new FileInfo(path).Length > MaxImportBytes)
            {
                return new ImportTextResponse(Status.Error, null, null, new ErrorDto("import:too_large", "The file is too large to import."));
            }

            var text = await File.ReadAllTextAsync(path, cancellationToken).ConfigureAwait(false);
            return new ImportTextResponse(Status.Ok, Path.GetFileName(path), text, null);
        }
        catch (Exception ex) when (RpcErrors.Map(ex) is { } error)
        {
            log.Write(LogLevel.Warning, $"Text import failed: {error.Code}");
            return new ImportTextResponse(Status.Error, null, null, error);
        }
    }

    [NeoRpcMethod("copyPngToClipboard")]
    public async ValueTask<CopyPngResponse> CopyPngToClipboardAsync(CopyPngRequest request, CancellationToken cancellationToken)
    {
        try
        {
            Validate(request.WidthPx, request.HeightPx, request.Scale);
            var raw = await ProducePngAsync(request.Svg, request.PngBase64, request.Scale, request.Background, cancellationToken).ConfigureAwait(false);
            var png = PngMetadata.AddSoftware(raw, SoftwareText);
            if (!await shell.WritePngToClipboardAsync(png, cancellationToken).ConfigureAwait(false))
            {
                return new CopyPngResponse(Status.Error, new ErrorDto("export:clipboard", "The image could not be copied."));
            }

            return new CopyPngResponse(Status.Ok, null);
        }
        catch (Exception ex) when (RpcErrors.Map(ex) is { } error)
        {
            log.Write(LogLevel.Warning, $"Copy as PNG failed: {error.Code}");
            return new CopyPngResponse(Status.Error, error);
        }
    }

    private static void Validate(int width, int height, double scale)
    {
        if (width is < 1 or > PngRenderer.MaxSide || height is < 1 or > PngRenderer.MaxSide)
        {
            throw new ExportException(ExportException.TooLarge, $"The image would be {width} x {height} px; the limit is {PngRenderer.MaxSide} px.");
        }

        if (!(scale >= 1 && scale <= 4))
        {
            throw new ExportException(ExportException.RenderFailed, "The scale must be between 1 and 4.");
        }
    }

    private async Task<byte[]> ProducePngAsync(string? svg, string? pngBase64, double scale, string background, CancellationToken cancellationToken)
    {
        if (!string.IsNullOrEmpty(svg))
        {
            if (svg.Length > MaxSvgChars)
            {
                throw new ExportException(ExportException.TooLarge, "The drawing is too large to export.");
            }

            // Rendering is CPU-bound; keep it off the caller's thread.
            return await Task.Run(() => renderer.Render(svg, (float)scale, background), cancellationToken).ConfigureAwait(false);
        }

        if (string.IsNullOrEmpty(pngBase64) || pngBase64.Length > MaxFallbackBase64Chars)
        {
            throw new ExportException(ExportException.RenderFailed, "There is nothing to export.");
        }

        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(pngBase64);
        }
        catch (FormatException ex)
        {
            throw new ExportException(ExportException.RenderFailed, "The image data is not valid.", ex);
        }

        if (!PngInfo.TryReadSize(bytes, out var w, out var h) || w > PngRenderer.MaxSide || h > PngRenderer.MaxSide)
        {
            throw new ExportException(ExportException.RenderFailed, "The image is not a valid PNG.");
        }

        log.Write(LogLevel.Info, $"Exported a PNG rendered by the page ({w} x {h}).");
        return bytes;
    }

    private static string SafeName(string name)
    {
        var invalid = Path.GetInvalidFileNameChars();
        var cleaned = new string([.. name.Where(c => !invalid.Contains(c))]).Trim();
        return cleaned.Length == 0 ? "Untitled" : cleaned;
    }
}
