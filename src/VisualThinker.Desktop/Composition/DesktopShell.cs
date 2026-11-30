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

    /// <summary>Asks where to save an SVG. Returns null when the user cancels.</summary>
    Task<string?> PickSaveSvgAsync(NeoRpcContext? context, string suggestedName, CancellationToken cancellationToken);

    /// <summary>Asks where to save a text file with the given extension (no dot). Returns null when canceled.</summary>
    Task<string?> PickSaveTextAsync(NeoRpcContext? context, string suggestedName, string extension, CancellationToken cancellationToken);

    /// <summary>Asks for a text file to import (outline, Mermaid, OPML, FreeMind). Returns null when canceled.</summary>
    Task<string?> PickOpenTextAsync(NeoRpcContext? context, CancellationToken cancellationToken);

    /// <summary>Puts a PNG on the system clipboard. Returns false when that failed.</summary>
    Task<bool> WritePngToClipboardAsync(byte[] png, CancellationToken cancellationToken);

    /// <summary>Opens an http or https address in the system browser. Returns false when it could not.</summary>
    Task<bool> OpenLinkAsync(Uri url, CancellationToken cancellationToken);

    void SetWindowTitle(NeoRpcContext? context, string title);

    /// <summary>Asks the main window to close; the close flow may still keep it open (Cancel on the save prompt).</summary>
    void CloseWindow();

    /// <summary>Asks "Save changes to Untitled?" with Save, Don't save and Cancel.</summary>
    Task<SaveChoice> AskSaveChangesAsync(string displayName, CancellationToken cancellationToken);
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

    /// <summary>
    /// Dialogs may only select files below these roots: the user's profile folder plus every local, removable or network
    /// drive, because people keep boards in project folders on other drives (for example D:\GitHub). Paths outside the
    /// roots are rejected by the host, which looked like a silent cancel.
    /// </summary>
    public static IReadOnlyList<string> FileRoots()
    {
        var roots = new List<string> { Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) };
        try
        {
            foreach (var drive in DriveInfo.GetDrives())
            {
                if (drive.DriveType is DriveType.Fixed or DriveType.Removable or DriveType.Network && drive.IsReady)
                {
                    roots.Add(drive.RootDirectory.FullName);
                }
            }
        }
        catch (IOException)
        {
            // Fall back to whatever was found; the profile folder is always there.
        }

        return roots;
    }

    public static NeoFileScope CreateFileScope() => new(FileRoots());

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

    public async Task<string?> PickSaveSvgAsync(NeoRpcContext? context, string suggestedName, CancellationToken cancellationToken)
    {
        var dialogs = desktop?.Dialogs ?? throw new InvalidOperationException("Desktop services are not ready.");
        var options = new NeoFileDialogOptions
        {
            Owner = OwnerOf(context),
            Title = "Export SVG",
            SuggestedFileName = suggestedName + ".svg",
            Filters = [new NeoFileDialogFilter("SVG image", ["svg"], [])],
            Scope = CreateFileScope(),
        };
        var result = await dialogs.SaveFileAsync(options, cancellationToken).ConfigureAwait(false);
        return result.IsSuccess ? result.Value : null;
    }

    public async Task<string?> PickSaveTextAsync(NeoRpcContext? context, string suggestedName, string extension, CancellationToken cancellationToken)
    {
        var dialogs = desktop?.Dialogs ?? throw new InvalidOperationException("Desktop services are not ready.");
        var options = new NeoFileDialogOptions
        {
            Owner = OwnerOf(context),
            Title = "Export",
            SuggestedFileName = suggestedName + "." + extension,
            Filters = [new NeoFileDialogFilter(extension.ToUpperInvariant() + " file", [extension], [])],
            Scope = CreateFileScope(),
        };
        var result = await dialogs.SaveFileAsync(options, cancellationToken).ConfigureAwait(false);
        return result.IsSuccess ? result.Value : null;
    }

    public async Task<string?> PickOpenTextAsync(NeoRpcContext? context, CancellationToken cancellationToken)
    {
        var dialogs = desktop?.Dialogs ?? throw new InvalidOperationException("Desktop services are not ready.");
        var options = new NeoFileDialogOptions
        {
            Owner = OwnerOf(context),
            Title = "Import",
            Filters =
            [
                new NeoFileDialogFilter("Outlines and diagrams", ["md", "markdown", "txt", "mmd", "mermaid", "opml", "mm"], []),
            ],
            Scope = CreateFileScope(),
        };
        var result = await dialogs.OpenFilesAsync(options, cancellationToken).ConfigureAwait(false);
        return result.IsSuccess && result.Value is { Count: > 0 } files ? files[0] : null;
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

    public void CloseWindow()
    {
        var window = mainWindow;
        if (window is null)
        {
            return;
        }

        // NeoWindow is UI-affine; RPC methods run on the thread pool.
        if (dispatcher is null || dispatcher.CheckAccess())
        {
            window.Close();
        }
        else
        {
            dispatcher.Post(() =>
            {
                if (!window.IsClosed)
                {
                    window.Close();
                }
            });
        }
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

    public async Task<SaveChoice> AskSaveChangesAsync(string displayName, CancellationToken cancellationToken)
    {
        var dialogs = desktop?.Dialogs;
        if (dialogs is null)
        {
            return SaveChoice.DontSave; // no dialogs: the recovery copy is kept by the caller's fallback
        }

        var result = await dialogs.ShowMessageAsync(
            new NeoMessageDialogOptions
            {
                Owner = mainWindow,
                Title = VisualThinker.Core.ProductInfo.Name,
                Message = $"Save changes to {displayName}?",
                Detail = "Your changes will be lost if you do not save them.",
                Icon = NeoDialogIcon.Question,
                Buttons = [NeoDialogButtonRole.Yes, NeoDialogButtonRole.No, NeoDialogButtonRole.Cancel],
            },
            cancellationToken).ConfigureAwait(false);
        if (!result.IsSuccess)
        {
            return SaveChoice.Cancel;
        }

        return result.Value switch
        {
            NeoDialogButtonRole.Yes => SaveChoice.Save,
            NeoDialogButtonRole.No => SaveChoice.DontSave,
            _ => SaveChoice.Cancel,
        };
    }

    private NeoWindow? OwnerOf(NeoRpcContext? context) => mainWindow;
}
