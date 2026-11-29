namespace VisualThinker.Core.Paths;

/// <summary>
/// Locations of everything the app writes outside user-chosen files. The root is injected so tests use a temp folder
/// and never share state.
/// </summary>
public sealed class AppPaths(string root)
{
    public string Root { get; } = Path.GetFullPath(root);

    public string Recovery => Path.Combine(Root, "Recovery");

    public string Sessions => Path.Combine(Root, "Sessions");

    public string Logs => Path.Combine(Root, "logs");

    public string SettingsFile => Path.Combine(Root, "settings.json");

    public string RecentFile => Path.Combine(Root, "recent.json");

    /// <summary>The per-board session folder holding the re-encoded images of an open board.</summary>
    public string SessionFolder(string boardId) => Path.Combine(Sessions, boardId);

    public string SessionAssets(string boardId) => Path.Combine(SessionFolder(boardId), "assets");

    /// <summary><c>%LOCALAPPDATA%\VisualThinker</c>.</summary>
    public static AppPaths Default() =>
        new(Environment.GetEnvironmentVariable(DataDirVariable) is { Length: > 0 } custom
            ? custom
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), ProductInfo.Name));

    /// <summary>Environment variable that moves all app data elsewhere; the kill test and other automation use it so they never touch real data.</summary>
    public const string DataDirVariable = "VISUALTHINKER_DATA_DIR";

    public void EnsureCreated()
    {
        Directory.CreateDirectory(Root);
        Directory.CreateDirectory(Recovery);
        Directory.CreateDirectory(Sessions);
        Directory.CreateDirectory(Logs);
    }
}
