using System.Text.Json;
using VisualThinker.Core.Files;
using VisualThinker.Core.Logging;

namespace VisualThinker.Core.Settings;

/// <summary>App-wide preferences. Defaults apply for any missing value; unknown fields are ignored.</summary>
public sealed record AppSettings
{
    /// <summary><c>light</c>, <c>dark</c> or <c>system</c>.</summary>
    public string Theme { get; init; } = "system";

    public string Language { get; init; } = "en";

    /// <summary>The eight most recently used custom colours, newest first (hex strings).</summary>
    public IReadOnlyList<string> RecentColors { get; init; } = [];

    /// <summary>Last export options as the frontend's JSON; the host does not interpret it.</summary>
    public string? LastExportOptionsJson { get; init; }

    public bool GridByDefault { get; init; } = true;

    public bool MinimapByDefault { get; init; }

    /// <summary>Whether agents (MCP) may drive the board. On by default; the View menu turns it off.</summary>
    public bool AgentAccess { get; init; } = true;
}

/// <summary>Reads and writes <c>settings.json</c>. A corrupt file never blocks start-up: defaults are used instead.</summary>
public sealed class SettingsStore(string path, ILog? log = null) : IDisposable
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly ILog logger = log ?? NullLog.Instance;
    private readonly SemaphoreSlim gate = new(1, 1);

    public void Dispose() => gate.Dispose();

    public async Task<AppSettings> LoadAsync(CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            if (!File.Exists(path))
            {
                return new AppSettings();
            }

            try
            {
                var text = await File.ReadAllTextAsync(path, cancellationToken).ConfigureAwait(false);
                return JsonSerializer.Deserialize<AppSettings>(text, Options) ?? new AppSettings();
            }
            catch (JsonException ex)
            {
                logger.Write(LogLevel.Warning, $"settings.json is corrupt, using defaults: {ex.Message}");
                KeepCorruptCopy();
                return new AppSettings();
            }
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task SaveAsync(AppSettings settings, CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            await AtomicFile.WriteAllTextAsync(path, JsonSerializer.Serialize(settings, Options), cancellationToken).ConfigureAwait(false);
        }
        finally
        {
            gate.Release();
        }
    }

    private void KeepCorruptCopy()
    {
        try
        {
            File.Move(path, path + ".corrupt", overwrite: true);
        }
        catch (IOException)
        {
            // Keeping a copy is a courtesy; the defaults are already in use.
        }
        catch (UnauthorizedAccessException)
        {
        }
    }
}
