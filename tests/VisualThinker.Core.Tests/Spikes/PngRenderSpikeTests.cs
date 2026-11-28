using System.Diagnostics;
using SkiaSharp;
using Svg.Skia;
using Svg.Skia.TypefaceProviders;
using System.Globalization;

namespace VisualThinker.Core.Tests.Spikes;

/// <summary>P0-06 spike: what does Svg.Skia render of the SVG our visuals will emit? Output goes to docs/decisions/img.</summary>
public class PngRenderSpikeTests
{
    private static string RepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "VisualThinker.slnx"))) dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("repo root not found");
    }

    private static string TinyPng()
    {
        using var bmp = new SKBitmap(8, 8);
        bmp.Erase(SKColors.OrangeRed);
        using var data = SKImage.FromBitmap(bmp).Encode(SKEncodedImageFormat.Png, 100);
        return Convert.ToBase64String(data.ToArray());
    }

    private static SKSvg Load(string svg)
    {
        var fonts = Path.Combine(RepoRoot(), "fonts");
        var sk = new SKSvg();
        foreach (var ttf in Directory.GetFiles(fonts, "*.ttf"))
            sk.Settings.TypefaceProviders!.Insert(0, new CustomTypefaceProvider(ttf));
        sk.FromSvg(svg);
        return sk;
    }

    private static void Save(SKSvg sk, string name, float scale)
    {
        var outDir = Path.Combine(RepoRoot(), "docs", "decisions", "img");
        Directory.CreateDirectory(outDir);
        sk.Save(Path.Combine(outDir, name), SKColors.White, SKEncodedImageFormat.Png, 100, scale, scale);
    }

    [Test]
    public async Task Render_FeatureSheet_ProducesPng()
    {
        var svg = $$"""
            <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="640" height="420" viewBox="0 0 640 420">
              <defs>
                <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%">
                  <feGaussianBlur in="SourceAlpha" stdDeviation="3" result="b"/>
                  <feOffset in="b" dx="0" dy="3" result="o0"/><feComponentTransfer in="o0" result="o"><feFuncA type="linear" slope="0.25"/></feComponentTransfer>
                  <feMerge><feMergeNode in="o"/><feMergeNode in="SourceGraphic"/></feMerge>
                </filter>
                <filter id="paper"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2"/></filter>
              </defs>
              <rect x="20" y="20" width="160" height="80" rx="8" fill="#E1F0FB" stroke="#1F6FA8" stroke-width="2" stroke-dasharray="6 4" filter="url(#shadow)"/>
              <ellipse cx="270" cy="60" rx="70" ry="40" fill="#FFEEDD" stroke="#A04E0F" stroke-width="2"/>
              <path d="M360 100 C 400 0, 440 0, 480 100" fill="none" stroke="#333" stroke-width="2"/>
              <path d="M470 90 L480 100 L488 88" fill="none" stroke="#333" stroke-width="2"/>
              <text x="30" y="140" font-family="Inter" font-size="14">Inter regular and <tspan font-weight="700">bold</tspan> <tspan font-style="italic">italic</tspan></text>
              <text x="300" y="170" font-family="IBM Plex Sans Arabic" font-size="18" direction="rtl" text-anchor="end">مرحبا بالعالم (rtl, anchor end)</text>
              <text x="320" y="170" font-family="IBM Plex Sans Arabic" font-size="18">مرحبا بالعالم الجميل</text>
              <text x="320" y="196" font-family="IBM Plex Sans Arabic" font-size="18" direction="rtl">مرحبا بالعالم الجميل</text>
              <text x="30" y="200" font-family="Caveat" font-size="24">Caveat hand drawn</text>
              <rect x="20" y="230" width="140" height="90" fill="#FFF3B0" filter="url(#paper)" opacity="0.8"/>
              <image x="200" y="230" width="40" height="40" href="data:image/png;base64,{{TinyPng()}}"/>
              <rect x="280" y="230" width="100" height="60" fill="#6A5ACD" opacity="0.4"/>
            </svg>
            """;
        var sk = Load(svg);
        var sw = Stopwatch.StartNew();
        Save(sk, "spike-features.png", 2f);
        sw.Stop();
        Console.WriteLine($"feature sheet 2x: {sw.ElapsedMilliseconds} ms");
        await Assert.That(sk.Picture).IsNotNull();
    }

    [Test]
    [NotInParallel("perf")]
    [Category("Perf")]
    public async Task Render_FiveHundredElements_Timing()
    {
        var sb = new System.Text.StringBuilder("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"2000\" height=\"1000\">");
        for (var i = 0; i < 500; i++)
        {
            var x = i % 25 * 80; var y = i / 25 * 50;
            sb.Append(CultureInfo.InvariantCulture, $"<rect x=\"{x}\" y=\"{y}\" width=\"70\" height=\"40\" rx=\"6\" fill=\"#E1F0FB\" stroke=\"#1F6FA8\"/>");
            sb.Append(CultureInfo.InvariantCulture, $"<text x=\"{x + 6}\" y=\"{y + 24}\" font-family=\"Inter\" font-size=\"12\">Item {i}</text>");
        }
        sb.Append("</svg>");
        var sw = Stopwatch.StartNew();
        var sk = Load(sb.ToString());
        using var bmp = new SKBitmap(4000, 2000);
        using (var canvas = new SKCanvas(bmp)) { canvas.Scale(2f); canvas.DrawPicture(sk.Picture); }
        sw.Stop();
        Console.WriteLine($"500 elements at 2x: {sw.ElapsedMilliseconds} ms");
        await Assert.That(sw.ElapsedMilliseconds).IsLessThan(5000);
    }
}
