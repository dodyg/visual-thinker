using NeoAstra;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Recovery;

namespace VisualThinker.Desktop.Composition;

/// <summary>What the window shows, as far as closing it is concerned. Written by <c>BoardService</c>, read by the coordinator.</summary>
public sealed class BoardWindowState
{
    private volatile string? boardId;
    private volatile string? path;
    private volatile string displayName = "Untitled";
    private volatile bool pageDirty;

    public string? BoardId { get => boardId; set => boardId = value; }

    /// <summary>The file the board is saved to; null for an untitled board.</summary>
    public string? Path { get => path; set => path = value; }

    public string DisplayName { get => displayName; set => displayName = value; }

    /// <summary>The page's last report: changes not yet written anywhere.</summary>
    public bool PageDirty { get => pageDirty; set => pageDirty = value; }
}

/// <summary>The user's answer to "Save changes to Untitled?".</summary>
public enum SaveChoice
{
    Save,
    DontSave,
    Cancel,
}

/// <summary>What closing the window should do.</summary>
public enum CloseAction
{
    /// <summary>Nothing unsaved: close, and delete the recovery copy.</summary>
    CloseClean,

    /// <summary>A titled board with changes: ask the page to write them now, then close.</summary>
    FlushThenClose,

    /// <summary>An untitled board with work: ask the user.</summary>
    Ask,

    /// <summary>A stop that is not an ordinary close (session end): leave everything on disk as it is.</summary>
    Leave,
}

/// <summary>
/// Close flow (P5-02). A dirty titled board is flushed by the page before the window goes; an untitled board with work
/// asks "Save changes?" (Save, Don't save, Cancel); a clean close deletes the recovery copy so the next start does not
/// offer it. If the page does not answer within <see cref="FlushTimeout"/> the window closes anyway: the autosave on disk
/// is at most two seconds old. Windows session end cannot wait, so it leaves everything as it is.
/// </summary>
public sealed class CloseCoordinator(BoardWindowState state, RecoveryStore recovery, IDesktopShell shell, ILog log)
{
    public static readonly TimeSpan FlushTimeout = TimeSpan.FromSeconds(3);

    private Func<string, string, Task>? publishFlushRequested;
    private TaskCompletionSource<bool>? pending;

    /// <summary>Sets how a flush request reaches the page: board id and action ("flush" or "save").</summary>
    public void UsePublisher(Func<string, string, Task> publish) => publishFlushRequested = publish;

    /// <summary>The page's answer to a flush request; <paramref name="ok"/> is false when the user canceled a save dialog.</summary>
    public void CompleteFlush(bool ok) => pending?.TrySetResult(ok);

    /// <summary>The decision, without side effects.</summary>
    public static CloseAction Decide(NeoWindowCloseReason reason, bool canCancel, bool titled, bool pageDirty, bool recoveryExists)
    {
        if (reason is NeoWindowCloseReason.SessionEnd || (!canCancel && reason is not NeoWindowCloseReason.Automated))
        {
            return CloseAction.Leave;
        }

        if (titled)
        {
            return pageDirty ? CloseAction.FlushThenClose : CloseAction.CloseClean;
        }

        return pageDirty || recoveryExists ? CloseAction.Ask : CloseAction.CloseClean;
    }

    public ValueTask OnCloseRequestedAsync(NeoWindowCloseRequest request) =>
        HandleAsync(request.Reason, request.CanCancel, request.Cancel, request.DeadlineToken);

    /// <summary>The close flow; <paramref name="cancel"/> keeps the window open.</summary>
    public async ValueTask HandleAsync(NeoWindowCloseReason reason, bool canCancel, Action cancel, CancellationToken deadline)
    {
        var id = state.BoardId;
        var action = Decide(reason, canCancel, state.Path is not null, state.PageDirty, id is not null && File.Exists(recovery.BoardFile(id)));
        try
        {
            switch (action)
            {
                case CloseAction.Leave:
                    return;
                case CloseAction.FlushThenClose:
                    if (await RequestFlushAsync(id, "flush", deadline).ConfigureAwait(false) == false)
                    {
                        if (canCancel)
                        {
                            cancel();
                        }

                        return;
                    }

                    DiscardRecovery(id);
                    return;
                case CloseAction.Ask:
                    await AskAsync(reason, cancel, id, deadline).ConfigureAwait(false);
                    return;
                default:
                    DiscardRecovery(id);
                    return;
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // Never trap the user in a window that cannot close: the recovery copy is the safety net.
            log.Write(LogLevel.Warning, $"Close flow failed: {ex.Message}");
        }
    }

    private async Task AskAsync(NeoWindowCloseReason reason, Action cancel, string? id, CancellationToken deadline)
    {
        if (reason is NeoWindowCloseReason.Automated)
        {
            await RequestFlushAsync(id, "flush", deadline).ConfigureAwait(false); // no prompt; the copy stays
            return;
        }

        var choice = await shell.AskSaveChangesAsync(state.DisplayName, deadline).ConfigureAwait(false);
        switch (choice)
        {
            case SaveChoice.Cancel:
                cancel();
                break;
            case SaveChoice.DontSave:
                DiscardRecovery(id);
                break;
            default:
                var saved = await RequestFlushAsync(id, "save", deadline, TimeSpan.FromMinutes(5)).ConfigureAwait(false);
                if (saved == false)
                {
                    cancel(); // the user canceled the Save dialog: stay open
                }
                else
                {
                    DiscardRecovery(id);
                }

                break;
        }
    }

    /// <summary>Asks the page to flush or save; returns its answer, or null when it did not answer in time.</summary>
    private async Task<bool?> RequestFlushAsync(string? id, string action, CancellationToken cancellation, TimeSpan? timeout = null)
    {
        if (id is null || publishFlushRequested is null)
        {
            return null;
        }

        var tcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        pending = tcs;
        try
        {
            await publishFlushRequested(id, action).ConfigureAwait(false);
            var wait = timeout ?? FlushTimeout;
            var finished = await Task.WhenAny(tcs.Task, Task.Delay(wait, cancellation)).ConfigureAwait(false);
            if (finished == tcs.Task)
            {
                return await tcs.Task.ConfigureAwait(false);
            }

            log.Write(LogLevel.Warning, "The page did not answer the flush request in time; closing anyway.");
            return null;
        }
        catch (OperationCanceledException)
        {
            return null;
        }
        finally
        {
            pending = null;
        }
    }

    private void DiscardRecovery(string? id)
    {
        if (id is not null)
        {
            recovery.Discard(id);
        }
    }
}
