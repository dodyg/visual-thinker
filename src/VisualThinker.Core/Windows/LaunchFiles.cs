namespace VisualThinker.Core.Windows;

/// <summary>Picks the board file out of the arguments of a launch (double-click in Explorer, or a second process).</summary>
public static class LaunchFiles
{
    /// <summary>
    /// The first argument that names an existing file with the board extension, as a full path; null when there is none.
    /// Relative paths are resolved against <paramref name="workingDirectory"/> (the second process's, not ours).
    /// </summary>
    public static string? FirstBoard(IEnumerable<string> arguments, string? workingDirectory, Func<string, bool>? exists = null)
    {
        exists ??= File.Exists;
        foreach (var arg in arguments)
        {
            if (string.IsNullOrWhiteSpace(arg) || arg.StartsWith('-') ||
                !arg.EndsWith(ProductInfo.FileExtension, StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            try
            {
                var full = Path.IsPathRooted(arg) || string.IsNullOrEmpty(workingDirectory)
                    ? Path.GetFullPath(arg)
                    : Path.GetFullPath(arg, workingDirectory);
                if (exists(full))
                {
                    return full;
                }
            }
            catch (ArgumentException)
            {
                // Not a usable path; try the next argument.
            }
        }

        return null;
    }
}
