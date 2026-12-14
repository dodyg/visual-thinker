using System.Globalization;
using SkiaSharp;
using Svg.Skia;

namespace VisualThinker.Core.Rendering;

/// <summary>Rasterizes the SVG the page produces into a PNG, identically on every machine.</summary>
public sealed class PngRenderer(FontRegistry fonts)
{
    public const int MaxSide = 16_384;

    /// <summary>
    /// Renders <paramref name="svg"/> at <paramref name="scale"/>. <paramref name="background"/> is a
    /// <c>#rrggbb</c> colour to clear to, or null/"transparent" to keep the alpha channel.
    /// </summary>
    public byte[] Render(string svg, float scale, string? background)
    {
        if (!(scale >= 0.1f && scale <= 8f))
        {
            throw new ExportException(ExportException.RenderFailed, "The scale is out of range.");
        }

        try
        {
            using var sk = new SKSvg();
            foreach (var provider in fonts.Providers)
            {
                sk.Settings.TypefaceProviders!.Insert(0, provider);
            }

            if (sk.FromSvg(svg) is null || sk.Picture is not { } picture)
            {
                throw new ExportException(ExportException.RenderFailed, "The drawing could not be read.");
            }

            var width = (long)Math.Ceiling(picture.CullRect.Width * scale);
            var height = (long)Math.Ceiling(picture.CullRect.Height * scale);
            if (width < 1 || height < 1 || width > MaxSide || height > MaxSide)
            {
                throw new ExportException(ExportException.TooLarge, $"The image would be {width} x {height} px; the limit is {MaxSide} px.");
            }

            var info = new SKImageInfo((int)width, (int)height, SKColorType.Rgba8888, SKAlphaType.Premul, SKColorSpace.CreateSrgb());
            using var surface = SKSurface.Create(info) ?? throw new ExportException(ExportException.RenderFailed, "The image is too large to render.");
            var canvas = surface.Canvas;
            canvas.Clear(ParseBackground(background));
            canvas.Scale(scale);
            canvas.DrawPicture(picture);
            using var image = surface.Snapshot();
            using var data = image.Encode(SKEncodedImageFormat.Png, 100);
            return data.ToArray();
        }
        catch (ExportException)
        {
            throw;
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            throw new ExportException(ExportException.RenderFailed, "The image could not be rendered.", ex);
        }
    }

    /// <summary>Draw the same vector picture through each frame, measured from the SVG viewBox origin.</summary>
    public void WriteSlides(Stream output, string svg, IReadOnlyList<SKRect> frames, string background, CancellationToken token)
    {
        const float width = 960, height = 540;
        try
        {
            using var sk = new SKSvg();
            foreach (var provider in fonts.Providers) sk.Settings.TypefaceProviders!.Insert(0, provider);
            if (sk.FromSvg(svg) is null || sk.Picture is not { } picture)
                throw new ExportException(ExportException.RenderFailed, "The drawing could not be read.");
            var color = ParseBackground(background);
            using var pdf = SKDocument.CreatePdf(output);
            foreach (var frame in frames)
            {
                token.ThrowIfCancellationRequested();
                if (!(frame.Width >= 1 && frame.Height >= 1 && float.IsFinite(frame.Width) && float.IsFinite(frame.Height)))
                    throw new ExportException(ExportException.RenderFailed, "Invalid slide dimensions.");
                var scale = Math.Min(3f, Math.Min(width / frame.Width, height / frame.Height) / 1.12f);
                var canvas = pdf.BeginPage(width, height);
                canvas.Clear(color);
                canvas.Translate(width / 2, height / 2);
                canvas.Scale(scale);
                canvas.Translate(-frame.MidX, -frame.MidY);
                canvas.ClipRect(frame);
                canvas.DrawPicture(picture);
                pdf.EndPage();
            }
            pdf.Close();
        }
        catch (Exception ex) when (ex is not (OperationCanceledException or OutOfMemoryException or ExportException or IOException))
        {
            throw new ExportException(ExportException.RenderFailed, "The presentation could not be rendered.", ex);
        }
    }

    private static SKColor ParseBackground(string? background)
    {
        if (string.IsNullOrWhiteSpace(background) || background.Equals("transparent", StringComparison.OrdinalIgnoreCase))
        {
            return SKColors.Transparent;
        }

        var hex = background.AsSpan().TrimStart('#');
        if (hex.Length == 6 && uint.TryParse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var rgb))
        {
            return new SKColor((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb);
        }

        throw new ExportException(ExportException.RenderFailed, "The background colour is not valid.");
    }
}
