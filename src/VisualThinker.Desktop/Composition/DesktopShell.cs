using NeoAstra;
using NeoAstra.Desktop;
using NeoAstra.Desktop.Clipboard;
using NeoAstra.Desktop.Dialogs;
using NeoAstra.Rpc;

namespace VisualThinker.Desktop.Composition;

/// <summary>
/// The few native things the RPC services need: file dialogs, opening a link, and the window title. Services depend on
/// this interface so they can be tested with fakes and so they hold no NeoAstra types beyond the edges.
/// </summary>
public interface IDesktopShell
{
    /// <summary>Asks for a board file to open. Returns null when the user cancels.</summary>
    Task<string?> PickOpenFileAsync(NeoRpcContext? context, CancellationToken cancellationToken);

    /// <summary>Asks where to save. Returns null when the user cancels.</summary>
    Task<string?> PickSaveFileAsync(NeoRpcContext? context, string suggestedName, CancellationToken cancellationToken);

    /// <summary>Asks where to save a PNG. Returns null when the user cancels.</summary>
    Task<string?> PickSavePngAsync(NeoRpcContext? context, string suggestedName, CancellationToken cancellationToken);

    /// <summary>Puts a PNG on the system clipboard. Returns false when that failed.</summary>
    Task<bool> WritePngToClipboardAsync(byte[] png, CancellationToken cancellationToken);

    /// <summary>Opens an http or https address in the system browser. Returns false when it could not.</summary>
    Task<bool> OpenLinkAsync(Uri url, CancellationToken cancellationToken);

    void SetWindowTitle(NeoRpcContext? context, string title);
}

/// <summary>
/// The real shell. The desktop services and UI dispatcher only exist once the application has started, so they are
/// attached later by <c>UsePlugins</c>; calls before that fail safe.
/// </summary>
public sealed class NeoDesktopShell : IDesktopShell
{
    private NeoDesktopServices? desktop;
    private NeoDispatcher? dispatcher;
    private NeoWindow? mainWindow;

    /// <summary>Dialogs may only select files below these roots: the user's profile folder.</summary>
    public static NeoFileScope CreateFileScope() =>
        new([Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)]);

    /// <summary>
    /// Version 1 has one window per process (multi-window arrives in P5-01, which replaces this with a registry), so
    /// the main window is both the dialogs' owner and the window whose title is set.
    /// </summary>
    public void AttachMainWindow(NeoWindow window) => mainWindow = window;

    public void Attach(NeoDesktopServices services, NeoDispatcher uiDispatcher)
    {
        desktop = services;
        dispatcher = uiDispatcher;
    }

    private NeoFileDialogOptions Options(NeoRpcContext? context, string title, string? suggested) =>
        new()
        {
            Owner = OwnerOf(context),
            Title = title,
            SuggestedFileName = suggested,
            Filters = [new NeoFileDialogFilter(VisualThinker.Core.ProductInfo.FileTypeName, [VisualThinker.Core.ProductInfo.FileExtensionWithoutDot], [])],
            Scope = CreateFileScope(),
        };

    public async Task<string?> PickOpenFileAsync(NeoRpcContext? context, CancellationToken cancellationToken)
    {
        var dialogs = desktop?.Dialogs ?? throw new InvalidOperationException("Desktop services are not ready.");
        var result = await dialogs.OpenFilesAsync(Options(context, "Open board", null), cancellationToken).ConfigureAwait(false);
        return result.IsSuccess && result.Value is { Count: > 0 } files ? files[0] : null;
    }

    public async Task<string?> PickSaveFileAsync(NeoRpcContext? context, string suggestedName, CancellationToken cancellationToken)
    {
        var dialogs = desktop?.Dialogs ?? throw new InvalidOperationException("Desktop services are not ready.");
        var name = suggestedName + VisualThinker.Core.ProductInfo.FileExtension;
        var result = await dialogs.SaveFileAsync(Options(context, "Save board", name), cancellationToken).ConfigureAwait(false);
        return result.IsSuccess ? result.Value : null;
    }

    public async Task<string?> PickSavePngAsync(NeoRpcContext? context, string suggestedName, CancellationToken cancellationToken)
    {
        var dialogs = desktop?.Dialogs ?? throw new InvalidOperationException("Desktop services are not ready.");
        var options = new NeoFileDialogOptions
        {
            Owner = OwnerOf(context),
            Title = "Export PNG",
            SuggestedFileName = suggestedName + ".png",
            Filters = [new NeoFileDialogFilter("PNG image", ["png"], [])],
            Scope = CreateFileScope(),
        };
        var result = await dialogs.SaveFileAsync(options, cancellationToken).ConfigureAwait(false);
        return result.IsSuccess ? result.Value : null;
    }

    public async Task<bool> WritePngToClipboardAsync(byte[] png, CancellationToken cancellationToken)
    {
        var clipboard = desktop?.Clipboard ?? throw new InvalidOperationException("Desktop services are not ready.");
        var result = await clipboard.WriteAsync(NeoClipboardFormat.Png, png, cancellationToken).ConfigureAwait(false);
        return result == NeoDesktopStatus.Success;
    }

    public async Task<bool> OpenLinkAsync(Uri url, CancellationToken cancellationToken)
    {
        var opener = desktop?.Opener ?? throw new InvalidOperationException("Desktop services are not ready.");
        var status = await opener.OpenUrlAsync(url, cancellationToken).ConfigureAwait(false);
        return status == NeoDesktopStatus.Success;
    }

    public void SetWindowTitle(NeoRpcContext? context, string title)
    {
        var window = mainWindow;
        if (window is null)
        {
            return;
        }

        // NeoWindow is UI-affine; RPC methods run on the thread pool.
        if (dispatcher is null || dispatcher.CheckAccess())
        {
            window.Title = title;
        }
        else
        {
            dispatcher.Post(() =>
            {
                if (!window.IsClosed)
                {
                    window.Title = title;
                }
            });
        }
    }

    private NeoWindow? OwnerOf(NeoRpcContext? context) => mainWindow;
}
