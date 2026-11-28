namespace VisualThinker.Core.Logging;

public enum LogLevel
{
    Debug,
    Info,
    Warning,
    Error,
}

public interface ILog
{
    void Write(LogLevel level, string message);
}

/// <summary>Discards everything; for tests and for code that has no log yet.</summary>
public sealed class NullLog : ILog
{
    public static NullLog Instance { get; } = new();

    public void Write(LogLevel level, string message)
    {
    }
}
