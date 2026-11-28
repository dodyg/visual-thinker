using System.Text.Json;
using NeoAstra.Rpc;
using VisualThinker.Core;
using VisualThinker.Core.Files;
using VisualThinker.Core.Images;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Paths;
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
    AppPaths paths,
    StartupFile startup,
    ILog log,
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

    private async Task<BoardResponse> OpenCoreAsync(string file, CancellationToken cancellationToken)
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

            boardId = opened.BoardId;
            path = opened.Path;
            displayName = System.IO.Path.GetFileNameWithoutExtension(opened.Path);
            lastWrittenRevision = -1;
            readOnlyUntilEdit = true; // opened files are not written until the first change
            await recent.AddAsync(opened.Path, cancellationToken).ConfigureAwait(false);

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

            var payload = new BoardPayload(opened.BoardId, opened.Path, displayName, opened.Json, assets, readOnlyUntilEdit);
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

    [NeoRpcMethod("listRecent")]
    public async ValueTask<ListRecentResponse> ListRecentAsync(ListRecentRequest request, CancellationToken cancellationToken)
    {
        var list = await recent.ListAsync(cancellationToken).ConfigureAwait(false);
        return new ListRecentResponse([.. list.Select(e => new RecentItemDto(e.Path, e.Name, e.LastOpenedUtc.ToString("O", System.Globalization.CultureInfo.InvariantCulture), e.Exists))]);
    }

    [NeoRpcMethod("reportState")]
    public ValueTask<ReportStateResponse> ReportStateAsync(ReportStateRequest request, NeoRpcContext context)
    {
        var name = string.IsNullOrWhiteSpace(request.Title) ? displayName : request.Title.Trim();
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
    }

    /// <summary>The session id when it is this window's current board; page-invented ids are refused.</summary>
    private string? SessionFor(string requested) => boardId is not null && boardId == requested ? boardId : null;

    private async Task WriteRecoveryAsync(string session, string json, CancellationToken cancellationToken)
    {
        Directory.CreateDirectory(paths.Recovery);
        var file = System.IO.Path.Combine(paths.Recovery, session + ProductInfo.FileExtension);
        await store.SaveAsync(session, file, json, cancellationToken).ConfigureAwait(false);
        var meta = JsonSerializer.Serialize(new RecoveryMeta(path, clock.GetUtcNow(), displayName), RecoveryJson.Options);
        await AtomicFile.WriteAllTextAsync(System.IO.Path.Combine(paths.Recovery, session + ".meta.json"), meta, cancellationToken).ConfigureAwait(false);
    }

    private void DeleteRecovery(string session)
    {
        foreach (var f in new[] { session + ProductInfo.FileExtension, session + ".meta.json" })
        {
            try
            {
                File.Delete(System.IO.Path.Combine(paths.Recovery, f));
            }
            catch (IOException)
            {
                // A stale recovery file is offered again on the next start and can be discarded then.
            }
        }
    }

    private static string SafeName(string name)
    {
        var invalid = System.IO.Path.GetInvalidFileNameChars();
        var cleaned = new string([.. name.Where(c => !invalid.Contains(c))]).Trim();
        return cleaned.Length == 0 ? "Untitled" : cleaned;
    }
}

internal sealed record RecoveryMeta(string? OriginalPath, DateTimeOffset SavedUtc, string DisplayName);

internal static class RecoveryJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);
}
