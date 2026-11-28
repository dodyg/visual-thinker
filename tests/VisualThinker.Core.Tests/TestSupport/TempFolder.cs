using VisualThinker.Core.Logging;

namespace VisualThinker.Core.Tests.TestSupport;

/// <summary>Base class: every test gets its own temp folder (tests run in parallel) and it is deleted afterwards.</summary>
public abstract class TempFolderTests
{
    protected string Root { get; private set; } = string.Empty;

    [Before(Test)]
    public void CreateRoot()
    {
        Root = Path.Combine(Path.GetTempPath(), "vt-tests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Root);
    }

    [After(Test)]
    public void DeleteRoot()
    {
        try
        {
            Directory.Delete(Root, recursive: true);
        }
        catch (IOException)
        {
        }
    }

    protected string PathIn(string name) => Path.Combine(Root, name);
}

public sealed class RecordingLog : ILog
{
    public List<(LogLevel Level, string Message)> Entries { get; } = [];

    public void Write(LogLevel level, string message) => Entries.Add((level, message));
}

public sealed class FakeTime(DateTimeOffset start) : TimeProvider
{
    private DateTimeOffset now = start;

    public override DateTimeOffset GetUtcNow() => now;

    public void Advance(TimeSpan by) => now += by;
}
