using NeoAstra.Rpc;
using VisualThinker.Core.Files;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Paths;
using VisualThinker.Desktop.Composition;
using VisualThinker.Desktop.Rpc;

namespace VisualThinker.Desktop.Tests;

/// <summary>Every test gets its own temp folder; tests run in parallel and must never share app paths.</summary>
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
    public override DateTimeOffset GetUtcNow() => start;
}

/// <summary>A hand-written fake for the native pieces: dialogs answer from queues, titles and links are recorded.</summary>
public sealed class FakeShell : IDesktopShell
{
    public Queue<string?> OpenAnswers { get; } = new();

    public Queue<string?> SaveAnswers { get; } = new();

    public List<string> SuggestedNames { get; } = [];

    public Queue<string?> SavePngAnswers { get; } = new();

    public Queue<string?> SaveSvgAnswers { get; } = new();

    public Queue<string?> SaveTextAnswers { get; } = new();

    public Queue<string?> OpenTextAnswers { get; } = new();

    public List<byte[]> Clipboard { get; } = [];

    public bool ClipboardSucceeds { get; set; } = true;

    public List<string> Titles { get; } = [];

    public List<Uri> Links { get; } = [];

    public bool LinksSucceed { get; set; } = true;

    public int OpenDialogs { get; private set; }

    public int SaveDialogs { get; private set; }

    public Task<string?> PickOpenFileAsync(NeoRpcContext? context, CancellationToken cancellationToken)
    {
        OpenDialogs++;
        return Task.FromResult(OpenAnswers.Count > 0 ? OpenAnswers.Dequeue() : null);
    }

    public Task<string?> PickSaveFileAsync(NeoRpcContext? context, string suggestedName, CancellationToken cancellationToken)
    {
        SaveDialogs++;
        SuggestedNames.Add(suggestedName);
        return Task.FromResult(SaveAnswers.Count > 0 ? SaveAnswers.Dequeue() : null);
    }

    public Task<string?> PickSavePngAsync(NeoRpcContext? context, string suggestedName, CancellationToken cancellationToken)
    {
        SuggestedNames.Add(suggestedName);
        return Task.FromResult(SavePngAnswers.Count > 0 ? SavePngAnswers.Dequeue() : null);
    }

    public Task<string?> PickSaveSvgAsync(NeoRpcContext? context, string suggestedName, CancellationToken cancellationToken)
    {
        SuggestedNames.Add(suggestedName);
        return Task.FromResult(SaveSvgAnswers.Count > 0 ? SaveSvgAnswers.Dequeue() : null);
    }

    public Task<string?> PickSaveTextAsync(NeoRpcContext? context, string suggestedName, string extension, CancellationToken cancellationToken)
    {
        SuggestedNames.Add(suggestedName);
        return Task.FromResult(SaveTextAnswers.Count > 0 ? SaveTextAnswers.Dequeue() : null);
    }

    public Task<string?> PickOpenTextAsync(NeoRpcContext? context, CancellationToken cancellationToken) =>
        Task.FromResult(OpenTextAnswers.Count > 0 ? OpenTextAnswers.Dequeue() : null);

    public Task<bool> WritePngToClipboardAsync(byte[] png, CancellationToken cancellationToken)
    {
        Clipboard.Add(png);
        return Task.FromResult(ClipboardSucceeds);
    }

    public Task<bool> OpenLinkAsync(Uri url, CancellationToken cancellationToken)
    {
        Links.Add(url);
        return Task.FromResult(LinksSucceed);
    }

    public void SetWindowTitle(NeoRpcContext? context, string title) => Titles.Add(title);

    public int CloseRequests { get; private set; }

    public void CloseWindow() => CloseRequests++;

    public VisualThinker.Desktop.Composition.SaveChoice NextChoice { get; set; } = VisualThinker.Desktop.Composition.SaveChoice.Cancel;

    public Task<VisualThinker.Desktop.Composition.SaveChoice> AskSaveChangesAsync(string displayName, CancellationToken cancellationToken) => Task.FromResult(NextChoice);
}

/// <summary>Builds a <see cref="BoardService"/> over a temp folder with fakes.</summary>
public sealed class BoardHarness
{
    public BoardHarness(string root, string? startupFile = null)
    {
        Paths = new AppPaths(Path.Combine(root, "app"));
        Paths.EnsureCreated();
        Log = new RecordingLog();
        Store = new BoardFileStore(Paths, Log);
        Recent = new RecentFiles(Paths.RecentFile, new FakeTime(new DateTimeOffset(2026, 5, 1, 0, 0, 0, TimeSpan.Zero)), Log);
        Shell = new FakeShell();
        Recovery = new VisualThinker.Core.Recovery.RecoveryStore(Paths, Log);
        WindowState = new VisualThinker.Desktop.Composition.BoardWindowState();
        Close = new VisualThinker.Desktop.Composition.CloseCoordinator(WindowState, Recovery, Shell, Log);
        Service = new BoardService(Store, Recent, Shell, Recovery, WindowState, Close, new StartupFile(startupFile), Log, new VisualThinker.Core.Images.ImageImporter(), new FakeTime(new DateTimeOffset(2026, 5, 1, 0, 0, 0, TimeSpan.Zero)));
    }

    public AppPaths Paths { get; }

    public VisualThinker.Core.Recovery.RecoveryStore Recovery { get; }

    public VisualThinker.Desktop.Composition.BoardWindowState WindowState { get; }

    public VisualThinker.Desktop.Composition.CloseCoordinator Close { get; }

    public RecordingLog Log { get; }

    public BoardFileStore Store { get; }

    public RecentFiles Recent { get; }

    public FakeShell Shell { get; }

    public BoardService Service { get; }

    /// <summary>The services never read the context; a default value stands in for it in tests.</summary>
    public static NeoRpcContext Context => default;
}
