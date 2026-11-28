using System.Globalization;

namespace VisualThinker.Core.Logging;

/// <summary>
/// Rolling text log: <c>app.log</c> up to <see cref="MaxBytes"/>, then it becomes <c>app.1.log</c>, then
/// <c>app.2.log</c>; the oldest is dropped. Never throws: logging must not take the app down.
/// </summary>
public sealed class FileLog(string directory, TimeProvider? time = null, long maxBytes = FileLog.DefaultMaxBytes, int files = 3) : ILog
{
    public const long DefaultMaxBytes = 1024 * 1024;

    private readonly Lock gate = new();
    private readonly TimeProvider clock = time ?? TimeProvider.System;

    public long MaxBytes { get; } = maxBytes;

    public string CurrentFile => Path.Combine(directory, "app.log");

    public void Write(LogLevel level, string message)
    {
        var line = string.Create(
            CultureInfo.InvariantCulture,
            $"{clock.GetUtcNow():yyyy-MM-ddTHH:mm:ss.fffZ} [{level}] {message.ReplaceLineEndings(" ")}{Environment.NewLine}");
        lock (gate)
        {
            try
            {
                Directory.CreateDirectory(directory);
                if (File.Exists(CurrentFile) && new FileInfo(CurrentFile).Length + line.Length > MaxBytes)
                {
                    Roll();
                }

                File.AppendAllText(CurrentFile, line);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                // Nothing sensible to do when the log itself fails.
            }
        }
    }

    private void Roll()
    {
        // app.log -> app.1.log -> ... -> app.{files-1}.log (the last one is overwritten).
        for (var i = files - 1; i >= 1; i--)
        {
            var from = i == 1 ? CurrentFile : Path.Combine(directory, $"app.{i - 1}.log");
            var to = Path.Combine(directory, $"app.{i}.log");
            if (File.Exists(from))
            {
                File.Move(from, to, overwrite: true);
            }
        }
    }
}
