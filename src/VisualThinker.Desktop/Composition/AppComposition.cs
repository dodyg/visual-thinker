using VisualThinker.Core.Images;
using VisualThinker.Core.Files;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Paths;
using VisualThinker.Core.Recovery;
using VisualThinker.Core.Rendering;
using VisualThinker.Core.Settings;
using VisualThinker.Desktop.Rpc;
using VisualThinker.Share;

namespace VisualThinker.Desktop.Composition;

/// <summary>
/// The composition root: builds the object graph once, before <c>NeoApp.Run</c>, and passes instances into the
/// generated <c>rpc.AddXxx(...)</c> calls. Services never construct their own dependencies.
/// </summary>
public sealed class AppServices
{
    public required AppPaths Paths { get; init; }

    public required ILog Log { get; init; }

    public required BoardFileStore Boards { get; init; }

    public required SettingsStore Settings { get; init; }

    public required RecentFiles Recent { get; init; }

    public required NeoDesktopShell Shell { get; init; }

    public required RecoveryStore Recovery { get; init; }

    public required BoardWindowState WindowState { get; init; }

    public required CloseCoordinator Close { get; init; }

    public required LaunchRouter Launch { get; init; }

    public required PngRenderer Renderer { get; init; }

    public required AgentBroker Agent { get; init; }

    public required ShareService Share { get; init; }

    public ImageImporter Images { get; init; } = new();

    /// <summary>A board file passed on the command line (double-click in Explorer); handed to the first window once.</summary>
    public StartupFile Startup { get; init; } = new(null);
}

/// <summary>Holds the startup file until a window takes it.</summary>
public sealed class StartupFile(string? path)
{
    private string? pending = path;

    public string? Take() => Interlocked.Exchange(ref pending, null);
}

public static class AppComposition
{
    public static AppServices Create(string[] args, AppPaths? paths = null)
    {
        paths ??= AppPaths.Default();
        paths.EnsureCreated();
        var log = new FileLog(paths.Logs);
        var recovery = new RecoveryStore(paths, log);
        var settings = new SettingsStore(paths.SettingsFile, log);
        var shell = new NeoDesktopShell();
        var renderer = new PngRenderer(new FontRegistry(Path.Combine(AppContext.BaseDirectory, "Fonts")));
        var windowState = new BoardWindowState();
        recovery.CleanStaleSessions(TimeSpan.FromDays(7), DateTimeOffset.UtcNow);
        var startup = args.FirstOrDefault(a => a.EndsWith(VisualThinker.Core.ProductInfo.FileExtension, StringComparison.OrdinalIgnoreCase) && File.Exists(a));
        return new AppServices
        {
            Paths = paths,
            Log = log,
            Boards = new BoardFileStore(paths, log),
            Settings = settings,
            Recent = new RecentFiles(paths.RecentFile, log: log),
            Shell = shell,
            Recovery = recovery,
            WindowState = windowState,
            Close = new CloseCoordinator(windowState, recovery, shell, log),
            Launch = new LaunchRouter(log),
            Renderer = renderer,
            Agent = new AgentBroker(renderer, log) { Enabled = settings.LoadAsync().GetAwaiter().GetResult().AgentAccess },
            Share = new ShareService(
                ShareEndpoint.Resolve(Environment.GetEnvironmentVariable(ShareEndpoint.EnvironmentVariable)),
                new TokenStore(Path.Combine(paths.Root, "share-token.bin")),
                uri => new ShareClient(uri),
                log),
            Startup = new StartupFile(startup is null ? null : Path.GetFullPath(startup)),
        };
    }
}
