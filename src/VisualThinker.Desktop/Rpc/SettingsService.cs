using NeoAstra.Rpc;
using VisualThinker.Core.Settings;
using VisualThinker.Desktop.Composition;
using VisualThinker.Desktop.Rpc.Dtos;

namespace VisualThinker.Desktop.Rpc;

/// <summary>App-wide preferences (theme, language, recent colours, last export options, grid and minimap defaults).</summary>
[NeoRpcService("settings", Version = 1)]
public sealed class SettingsService(SettingsStore store, AgentBroker? agent = null)
{
    private static readonly string[] Themes = ["system", "light", "paper", "sky", "mint", "rose", "lavender", "dark", "midnight", "nord", "dracula", "forest", "mocha"];

    [NeoRpcMethod("getSettings")]
    public async ValueTask<SettingsResponse> GetSettingsAsync(GetSettingsRequest request, CancellationToken cancellationToken) =>
        new(ToDto(await store.LoadAsync(cancellationToken).ConfigureAwait(false)));

    [NeoRpcMethod("setSettings")]
    public async ValueTask<SettingsResponse> SetSettingsAsync(SetSettingsRequest request, CancellationToken cancellationToken)
    {
        var s = request.Settings;
        // The page is trusted, but values are still normalised so a bad one cannot poison the file.
        var settings = new AppSettings
        {
            Theme = Themes.Contains(s.Theme) ? s.Theme : "system",
            Language = string.IsNullOrWhiteSpace(s.Language) ? "en" : s.Language,
            RecentColors = [.. s.RecentColors.Where(IsHex).Take(8)],
            LastExportOptionsJson = s.LastExportOptionsJson is { Length: <= 4096 } json ? json : null,
            GridByDefault = s.GridByDefault,
            MinimapByDefault = s.MinimapByDefault,
            AgentAccess = s.AgentAccess,
        };
        if (agent is not null)
        {
            agent.Enabled = settings.AgentAccess;
        }

        await store.SaveAsync(settings, cancellationToken).ConfigureAwait(false);
        return new SettingsResponse(ToDto(settings));
    }

    private static bool IsHex(string c) =>
        c.Length == 7 && c[0] == '#' && c.Skip(1).All(Uri.IsHexDigit);

    private static AppSettingsDto ToDto(AppSettings s) =>
        new(s.Theme, s.Language, s.RecentColors, s.LastExportOptionsJson, s.GridByDefault, s.MinimapByDefault, s.AgentAccess);
}
