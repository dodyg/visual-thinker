namespace VisualThinker.Core.Windows;

/// <summary>
/// Maps a board file to the window that has it open (P5-01), so opening a file that is already open focuses that window
/// instead of opening a second copy. Paths are compared after normalization: case-insensitively (Windows file systems),
/// with <c>..</c> and <c>.</c> resolved and trailing separators removed. Generic over the window type so it holds no
/// UI types and can be tested with plain objects. Thread-safe.
/// </summary>
public sealed class WindowRegistry<TWindow>
    where TWindow : class
{
    private readonly Dictionary<string, TWindow> byPath = new(StringComparer.OrdinalIgnoreCase);
    private readonly object gate = new();

    /// <summary>Records that <paramref name="window"/> has the file open. Returns false when another window already has it.</summary>
    public bool TryRegister(string path, TWindow window)
    {
        var key = BoardPath.Normalize(path);
        lock (gate)
        {
            if (byPath.TryGetValue(key, out var existing) && !ReferenceEquals(existing, window))
            {
                return false;
            }

            Remove(window);
            byPath[key] = window;
            return true;
        }
    }

    /// <summary>The window that has the file open, if any.</summary>
    public bool TryGet(string path, out TWindow? window)
    {
        lock (gate)
        {
            return byPath.TryGetValue(BoardPath.Normalize(path), out window);
        }
    }

    /// <summary>Forgets whatever file the window had open (it closed, or its board became untitled).</summary>
    public void Remove(TWindow window)
    {
        lock (gate)
        {
            foreach (var key in byPath.Where(p => ReferenceEquals(p.Value, window)).Select(p => p.Key).ToList())
            {
                byPath.Remove(key);
            }
        }
    }

    public int Count
    {
        get
        {
            lock (gate)
            {
                return byPath.Count;
            }
        }
    }
}

/// <summary>Path comparison for board files.</summary>
public static class BoardPath
{
    /// <summary>The comparison key of a path: full, no trailing separator. Throws for an empty or invalid path.</summary>
    public static string Normalize(string path)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(path);
        var full = Path.GetFullPath(path);
        var root = Path.GetPathRoot(full);
        return full.Length > (root?.Length ?? 0)
            ? full.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
            : full;
    }
}
