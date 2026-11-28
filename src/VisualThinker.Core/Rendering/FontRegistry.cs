using Svg.Skia.TypefaceProviders;

namespace VisualThinker.Core.Rendering;

/// <summary>
/// Loads the bundled TTF files once and offers them to Svg.Skia, so text renders with the same fonts on every machine
/// (proven in the P0-06 spike, docs/decisions/0001-png-rendering.md).
/// </summary>
public sealed class FontRegistry
{
    private readonly List<CustomTypefaceProvider> providers = [];

    public FontRegistry(string fontsFolder)
    {
        if (Directory.Exists(fontsFolder))
        {
            foreach (var ttf in Directory.GetFiles(fontsFolder, "*.ttf").Order(StringComparer.Ordinal))
            {
                providers.Add(new CustomTypefaceProvider(ttf));
            }
        }
    }

    public int Count => providers.Count;

    internal IReadOnlyList<CustomTypefaceProvider> Providers => providers;
}
