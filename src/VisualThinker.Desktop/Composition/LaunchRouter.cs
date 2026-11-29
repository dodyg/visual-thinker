using NeoAstra;
using VisualThinker.Core;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Windows;

namespace VisualThinker.Desktop.Composition;

/// <summary>
/// Single instance (P5-01). The first process owns the lock; a later launch (typically a double-click on a board file)
/// forwards its arguments to it and exits. The primary brings its window to the front and tells the page to open the
/// file. One window only for now: a file opened this way replaces the board shown (the page flushes it first).
/// </summary>
public sealed class LaunchRouter(ILog log)
{
    public const string ApplicationId = "com.visualthinker.app";

    private Func<string, Task>? publishOpen;
    private NeoSingleInstance? instance;
    private NeoWindow? mainWindow;

    /// <summary>Sets how an open request reaches the page.</summary>
    public void UsePublisher(Func<string, Task> publish) => publishOpen = publish;

    /// <summary>
    /// Starts acquiring the lock. Call from the main-window configuration callback (UI thread, before the window shows).
    /// A secondary process routes its launch, then shuts down with exit code 0.
    /// </summary>
    public void Start(NeoApplication application, string[] args)
    {
        var launch = new NeoLaunchEvent(
            NeoLaunchReason.SecondInstance,
            args,
            Directory.GetCurrentDirectory(),
            [],
            [],
            new Dictionary<string, string>());

        _ = Task.Run(async () =>
        {
            try
            {
                instance = await NeoSingleInstance.AcquireAsync(
                    application,
                    new NeoSingleInstanceOptions { ApplicationId = ApplicationId },
                    launch,
                    CancellationToken.None).ConfigureAwait(false);
                if (!instance.IsPrimary)
                {
                    application.Shutdown(0);
                }
            }
            catch (Exception ex)
            {
                // Without the lock the app still works; a second launch just opens a second process.
                log.Write(LogLevel.Error, $"Single-instance setup failed: {ex}");
            }
        });

        application.LaunchReceived += OnLaunchAsync;
    }

    private async ValueTask OnLaunchAsync(NeoLaunchEvent launch)
    {
        if (launch.Reason is not (NeoLaunchReason.SecondInstance or NeoLaunchReason.OpenFiles))
        {
            return; // the initial launch's file is handled by StartupFile
        }

        var path = LaunchFiles.FirstBoard(launch.Files.Concat(launch.Arguments), launch.WorkingDirectory);
        BringToFront(mainWindow);
        if (path is not null && publishOpen is not null)
        {
            try
            {
                await publishOpen(path).ConfigureAwait(false);
            }
            catch (Exception ex)
            {
                log.Write(LogLevel.Error, $"Could not tell the page to open a launched file: {ex}");
            }
        }
    }

    public void AttachMainWindow(NeoWindow window) => mainWindow = window;

    private static void BringToFront(NeoWindow? window)
    {
        if (window is null || window.IsClosed)
        {
            return;
        }

        // Show, then Restore, then Activate: a minimized or hidden window comes back and Windows may still refuse focus.
        window.Show();
        window.Restore();
        window.Activate();
    }
}
