using System.Text.Json;
using NeoAstra.Rpc;
using VisualThinker.Core;
using VisualThinker.Core.Files;
using VisualThinker.Core.Images;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Recovery;
using VisualThinker.Desktop.Composition;
using VisualThinker.Desktop.Rpc.Dtos;

namespace VisualThinker.Desktop.Rpc;

/// <summary>
/// The board a window shows: one instance per window (PerView). It holds the current file path and session, writes
/// board files and autosaves, and reports the dirty state to the title bar.
/// </summary>
[NeoRpcService("board", Version = 1)]
public sealed class BoardService(
    BoardFileStore store,
    RecentFiles recent,
    IDesktopShell shell,
    RecoveryStore recovery,
    BoardWindowState window,
    CloseCoordinator close,
    StartupFile startup,
    ILog log,
    ImageImporter images,
    TimeProvider? time = null) : IDisposable
{
    private readonly SemaphoreSlim gate = new(1, 1);
    private readonly TimeProvider clock = time ?? TimeProvider.System;

    private string? boardId;
    private string? path;
    private string displayName = "Untitled";
    private int lastWrittenRevision = -1;
    private bool readOnlyUntilEdit;

    public void Dispose()
    {
        if (boardId is not null)
        {
            store.DiscardSession(boardId);
        }

        gate.Dispose();
    }

    [NeoRpcMethod("getStartupBoard")]
    public async ValueTask<BoardResponse> GetStartupBoardAsync(GetStartupBoardRequest request, NeoRpcContext context, CancellationToken cancellationToken)
    {
        var file = startup.Take();
        if (file is not null)
        {
            return await OpenCoreAsync(file, cancellationToken).ConfigureAwait(false);
        }

        // No file: a new untitled board. Its JSON is empty, which tells the page to start from a default document.
        await gate.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            NewUntitled();
            return new BoardResponse(Status.Ok, new BoardPayload(boardId!, null, displayName, string.Empty, [], false), null);
        }
        finally
        {
            gate.Release();
        }
    }

    [NeoRpcMethod("openBoard")]
    public async ValueTask<BoardResponse> OpenBoardAsync(OpenBoardRequest request, NeoRpcContext context, CancellationToken cancellationToken)
    {
        var file = request.Path ?? await shell.PickOpenFileAsync(context, cancellationToken).ConfigureAwait(false);
        if (file is null)
        {
            return new BoardResponse(Status.Canceled, null, null);
        }

        return await OpenCoreAsync(file, cancellationToken).ConfigureAwait(false);
    }

    private async Task<BoardResponse> OpenCoreAsync(string file, CancellationToken cancellationToken, string? asPath = null, string? displayNameOverride = null)
    {
        await gate.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            OpenedBoard opened;
            try
            {
                opened = await store.OpenAsync(file, cancellationToken).ConfigureAwait(false);
            }
            catch (Exception ex) when (RpcErrors.Map(ex) is { } error)
            {
                return new BoardResponse(Status.Error, null, error);
            }

            if (boardId is not null)
            {
                store.DiscardSession(boardId); // the previous board of this window is replaced
            }

            var recovered = displayNameOverride is not null;
            boardId = opened.BoardId;
            path = recovered ? asPath : opened.Path;
            displayName = displayNameOverride ?? System.IO.Path.GetFileNameWithoutExtension(opened.Path);
            lastWrittenRevision = -1;
            readOnlyUntilEdit = !recovered; // opened files are not written until the first change; recovered work is dirty already
            Sync();
            if (!recovered)
            {
                await recent.AddAsync(opened.Path, cancellationToken).ConfigureAwait(false);
            }

            var assets = new List<AssetDto>();
            foreach (var id in opened.AssetIds)
            {
                var bytes = await store.ReadAssetAsync(opened.BoardId, id, cancellationToken).ConfigureAwait(false);
                if (PngInfo.TryReadSize(bytes, out var w, out var h))
                {
                    assets.Add(new AssetDto(id, w, h, Convert.ToBase64String(bytes)));
                }
                else
                {
                    log.Write(LogLevel.Warning, $"Asset {id} in {opened.Path} is not a valid PNG; skipped.");
                }
            }

            var payload = new BoardPayload(opened.BoardId, path, displayName, opened.Json, assets, readOnlyUntilEdit);
            return new BoardResponse(Status.Ok, payload, null);
        }
        finally
        {
            gate.Release();
        }
    }

    [NeoRpcMethod("saveBoard")]
    public async ValueTask<SaveResponse> SaveBoardAsync(SaveBoardRequest request, NeoRpcContext context, CancellationToken cancellationToken)
    {
        if (SessionFor(request.BoardId) is null)
        {
            return new SaveResponse(Status.Error, null, new ErrorDto(BoardException.NotFound, "This board is not open."));
        }

        var target = path;
        if (target is null)
        {
            // Untitled boards behave as Save As.
            return await SaveAsCoreAsync(request.BoardId, request.Revision, request.BoardJson, "Untitled", context, cancellationToken).ConfigureAwait(false);
        }

        return await WriteAsync(request.BoardId, request.Revision, request.BoardJson, target, cancellationToken).ConfigureAwait(false);
    }

    [NeoRpcMethod("saveBoardAs")]
    public ValueTask<SaveResponse> SaveBoardAsAsync(SaveBoardAsRequest request, NeoRpcContext context, CancellationToken cancellationToken) =>
        SaveAsCoreAsync(request.BoardId, request.Revision, request.BoardJson, request.SuggestedName, context, cancellationToken);

    private async ValueTask<SaveResponse> SaveAsCoreAsync(string id, int revision, string json, string suggestedName, NeoRpcContext context, CancellationToken cancellationToken)
    {
        var chosen = await shell.PickSaveFileAsync(context, SafeName(suggestedName), cancellationToken).ConfigureAwait(false);
        if (chosen is null)
        {
            return new SaveResponse(Status.Canceled, null, null);
        }

        if (!chosen.EndsWith(ProductInfo.FileExtension, StringComparison.OrdinalIgnoreCase))
        {
            chosen += ProductInfo.FileExtension;
        }

        return await WriteAsync(id, revision, json, chosen, cancellationToken).ConfigureAwait(false);
    }

    private async Task<SaveResponse> WriteAsync(string id, int revision, string json, string target, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            var session = SessionFor(id);
            if (session is null)
            {
                return new SaveResponse(Status.Error, null, new ErrorDto(BoardException.NotFound, "This board is not open."));
            }

            var error = await RpcErrors.CatchAsync(async () =>
            {
                var saved = await store.SaveAsync(session, target, json, cancellationToken).ConfigureAwait(false);
                path = saved.Path;
            }).ConfigureAwait(false);
            if (error is not null)
            {
                return new SaveResponse(Status.Error, null, error);
            }

            displayName = System.IO.Path.GetFileNameWithoutExtension(path!);
            lastWrittenRevision = Math.Max(lastWrittenRevision, revision);
            readOnlyUntilEdit = false;
            Sync();
            DeleteRecovery(session);
            await recent.AddAsync(path!, cancellationToken).ConfigureAwait(false);
            return new SaveResponse(Status.Ok, path, null);
        }
        finally
        {
            gate.Release();
        }
    }

    [NeoRpcMethod("autosave")]
    public async ValueTask<AutosaveResponse> AutosaveAsync(AutosaveRequest request, NeoRpcContext context, CancellationToken cancellationToken)
    {
        await gate.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            var session = SessionFor(request.BoardId);
            if (session is null)
            {
                return new AutosaveResponse(Status.Error, null, new ErrorDto(BoardException.NotFound, "This board is not open."));
            }

            var target = path is not null ? "file" : "recovery";
            // A revision that is not newer than the last write is stale (an older autosave arriving late): ignore it.
            if (request.Revision <= lastWrittenRevision)
            {
                return new AutosaveResponse(Status.Ok, target, null);
            }

            // Autosave is only called after a change, so the first one ends the read-only-until-edit state.
            readOnlyUntilEdit = false;
            var error = await RpcErrors.CatchAsync(async () =>
            {
                if (path is not null)
                {
                    await store.SaveAsync(session, path, request.BoardJson, cancellationToken).ConfigureAwait(false);
                    DeleteRecovery(session);
                }
                else
                {
                    await WriteRecoveryAsync(session, request.BoardJson, cancellationToken).ConfigureAwait(false);
                }
            }).ConfigureAwait(false);
            if (error is not null)
            {
                return new AutosaveResponse(Status.Error, null, error);
            }

            lastWrittenRevision = request.Revision;
            return new AutosaveResponse(Status.Ok, target, null);
        }
        finally
        {
            gate.Release();
        }
    }

    [NeoRpcMethod("listRecovered")]
    public ValueTask<ListRecoveredResponse> ListRecoveredAsync(ListRecoveredRequest request, CancellationToken cancellationToken) =>
        ValueTask.FromResult(new ListRecoveredResponse([.. recovery.List()
            .Select(r => new RecoveredItemDto(r.BoardId, r.DisplayName, r.SavedUtc.ToString("O", System.Globalization.CultureInfo.InvariantCulture), r.OriginalPath))]));

    /// <summary>
    /// Opens a recovery copy in this window (replacing its board). The board comes back under a new session id; the
    /// page marks it dirty. The copy is deleted once it has been opened, because the next autosave writes a new one.
    /// </summary>
    [NeoRpcMethod("restoreRecovered")]
    public async ValueTask<BoardResponse> RestoreRecoveredAsync(RestoreRecoveredRequest request, CancellationToken cancellationToken)
    {
        var item = recovery.List().FirstOrDefault(r => r.BoardId == request.BoardId);
        if (item is null)
        {
            return new BoardResponse(Status.Error, null, new ErrorDto(BoardException.NotFound, "That recovery copy no longer exists."));
        }

        var response = await OpenCoreAsync(item.FilePath, cancellationToken, asPath: item.OriginalPath, displayNameOverride: item.DisplayName).ConfigureAwait(false);
        if (response.Status == Status.Ok)
        {
            recovery.Discard(item.BoardId);
        }

        return response;
    }

    [NeoRpcMethod("discardRecovered")]
    public ValueTask<DiscardRecoveredResponse> DiscardRecoveredAsync(DiscardRecoveredRequest request, CancellationToken cancellationToken)
    {
        recovery.Discard(request.BoardId);
        return ValueTask.FromResult(new DiscardRecoveredResponse());
    }

    [NeoRpcMethod("listRecent")]
    public async ValueTask<ListRecentResponse> ListRecentAsync(ListRecentRequest request, CancellationToken cancellationToken)
    {
        var list = await recent.ListAsync(cancellationToken).ConfigureAwait(false);
        return new ListRecentResponse([.. list.Select(e => new RecentItemDto(e.Path, e.Name, e.LastOpenedUtc.ToString("O", System.Globalization.CultureInfo.InvariantCulture), e.Exists))]);
    }

    /// <summary>
    /// Adds an image to this board's session: decodes it, refuses oversized input, downscales to at most 4,096 px and
    /// stores a re-encoded PNG under a new asset id. The original bytes are never kept.
    /// </summary>
    [NeoRpcMethod("importImage")]
    public async ValueTask<ImportImageResponse> ImportImageAsync(ImportImageRequest request, CancellationToken cancellationToken)
    {
        if (SessionFor(request.BoardId) is not { } session)
        {
            return new ImportImageResponse(Status.Error, null, new ErrorDto(BoardException.NotFound, "This board is not open."));
        }

        // base64 grows the data by a third: refuse before decoding when it cannot fit the byte limit anyway.
        if (request.DataBase64.Length > ImageLimitsInfo.MaxBase64Length)
        {
            return new ImportImageResponse(Status.Error, null, new ErrorDto(ImageImportException.TooLarge, "The image file is too large."));
        }

        byte[] bytes;
        try
        {
            bytes = Convert.FromBase64String(request.DataBase64);
        }
        catch (FormatException)
        {
            return new ImportImageResponse(Status.Error, null, new ErrorDto(ImageImportException.Invalid, "The image data is not valid."));
        }

        ImportedImage imported;
        try
        {
            imported = await Task.Run(() => images.Import(bytes), cancellationToken).ConfigureAwait(false);
        }
        catch (ImageImportException ex)
        {
            log.Write(LogLevel.Info, $"Image refused ({ex.Code}).");
            return new ImportImageResponse(Status.Error, null, new ErrorDto(ex.Code, ex.Message));
        }

        var id = NewAssetId();
        await store.AddAssetAsync(session, id, imported.Png, cancellationToken).ConfigureAwait(false);
        return new ImportImageResponse(Status.Ok, new AssetDto(id, imported.Width, imported.Height, Convert.ToBase64String(imported.Png)), null);
    }

    /// <summary>A random asset id of the shape the board archive accepts (letters, digits, underscore, hyphen; 6 to 32).</summary>
    internal static string NewAssetId()
    {
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
        return string.Create(12, 0, static (span, _) =>
        {
            for (var i = 0; i < span.Length; i++)
            {
                span[i] = alphabet[System.Security.Cryptography.RandomNumberGenerator.GetInt32(alphabet.Length)];
            }
        });
    }

    /// <summary>The page's answer to a flush request (see <c>CloseCoordinator</c>).</summary>
    [NeoRpcMethod("flushed")]
    public ValueTask<FlushedResponse> FlushedAsync(FlushedRequest request)
    {
        if (request.BoardId == boardId)
        {
            close.CompleteFlush(request.Ok);
        }

        return ValueTask.FromResult(new FlushedResponse());
    }

    [NeoRpcMethod("reportState")]
    public ValueTask<ReportStateResponse> ReportStateAsync(ReportStateRequest request, NeoRpcContext context)
    {
        var name = string.IsNullOrWhiteSpace(request.Title) ? displayName : request.Title.Trim();
        window.PageDirty = request.Dirty;
        shell.SetWindowTitle(context, $"{(request.Dirty ? "• " : string.Empty)}{name} — {ProductInfo.Name}");
        return ValueTask.FromResult(new ReportStateResponse());
    }

    /// <summary>Starts a new untitled session for this window, replacing any previous one. Caller holds the gate.</summary>
    private void NewUntitled()
    {
        if (boardId is not null)
        {
            store.DiscardSession(boardId);
        }

        boardId = store.CreateSession();
        path = null;
        displayName = "Untitled";
        lastWrittenRevision = -1;
        readOnlyUntilEdit = false;
        Sync();
    }

    /// <summary>Tells the close flow what the window shows now.</summary>
    private void Sync()
    {
        window.BoardId = boardId;
        window.Path = path;
        window.DisplayName = displayName;
    }

    /// <summary>The session id when it is this window's current board; page-invented ids are refused.</summary>
    private string? SessionFor(string requested) => boardId is not null && boardId == requested ? boardId : null;

    private async Task WriteRecoveryAsync(string session, string json, CancellationToken cancellationToken)
    {
        await store.SaveAsync(session, recovery.BoardFile(session), json, cancellationToken).ConfigureAwait(false);
        var meta = RecoveryStore.SerializeMeta(new RecoveryMeta(path, clock.GetUtcNow(), displayName));
        await AtomicFile.WriteAllTextAsync(recovery.MetaFile(session), meta, cancellationToken).ConfigureAwait(false);
    }

    private void DeleteRecovery(string session) => recovery.Discard(session);

    private static string SafeName(string name)
    {
        var invalid = System.IO.Path.GetInvalidFileNameChars();
        var cleaned = new string([.. name.Where(c => !invalid.Contains(c))]).Trim();
        return cleaned.Length == 0 ? "Untitled" : cleaned;
    }
}

internal static class ImageLimitsInfo
{
    /// <summary>The longest base64 string that can hold a file within the default input limit (50 MB).</summary>
    public const int MaxBase64Length = (int)(50L * 1024 * 1024 / 3 * 4) + 8;
}
