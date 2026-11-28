using VisualThinker.Core.Logging;
using VisualThinker.Core.Paths;

namespace VisualThinker.Core.Files;

/// <summary>
/// Opens and saves board files. Each open board has a session folder holding its (re-encoded) images:
/// <c>Sessions\&lt;boardId&gt;\assets\&lt;id&gt;.png</c>. The frontend owns the JSON; the host only moves it in and out of
/// the ZIP together with the assets the JSON references.
/// </summary>
public sealed class BoardFileStore(AppPaths paths, ILog? log = null)
{
    private readonly ILog logger = log ?? NullLog.Instance;

    public static string NewBoardId() => Guid.NewGuid().ToString("N");

    /// <summary>Opens a board file into a new session. Throws <see cref="BoardException"/> for invalid files.</summary>
    public async Task<OpenedBoard> OpenAsync(string path, CancellationToken cancellationToken = default)
    {
        var full = Path.GetFullPath(path);
        if (!File.Exists(full))
        {
            throw new BoardException(BoardException.NotFound, "The file does not exist.");
        }

        var boardId = NewBoardId();
        var assetDir = paths.SessionAssets(boardId);
        try
        {
            await using var stream = new FileStream(full, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, FileOptions.Asynchronous);
            var contents = await BoardArchive.ExtractAsync(stream, assetDir, cancellationToken).ConfigureAwait(false);
            return new OpenedBoard(boardId, full, contents.Json, contents.ExtractedAssetIds);
        }
        catch
        {
            DiscardSession(boardId);
            throw;
        }
    }

    /// <summary>Creates an empty session for a new, untitled board.</summary>
    public string CreateSession()
    {
        var id = NewBoardId();
        Directory.CreateDirectory(paths.SessionAssets(id));
        return id;
    }

    /// <summary>Stores a re-encoded image in the session. The caller has already validated and re-encoded the bytes.</summary>
    public async Task AddAssetAsync(string boardId, string assetId, ReadOnlyMemory<byte> png, CancellationToken cancellationToken = default)
    {
        RequireId(boardId, assetId);
        var dir = paths.SessionAssets(boardId);
        Directory.CreateDirectory(dir);
        await File.WriteAllBytesAsync(Path.Combine(dir, assetId + ".png"), png.ToArray(), cancellationToken).ConfigureAwait(false);
    }

    public Task<byte[]> ReadAssetAsync(string boardId, string assetId, CancellationToken cancellationToken = default)
    {
        RequireId(boardId, assetId);
        return File.ReadAllBytesAsync(Path.Combine(paths.SessionAssets(boardId), assetId + ".png"), cancellationToken);
    }

    /// <summary>
    /// Writes the board file atomically: the JSON plus the assets it references (unreferenced assets are not written).
    /// Returns the ids that the JSON references but the session does not have; those are skipped and logged.
    /// </summary>
    public async Task<SaveResult> SaveAsync(string boardId, string path, string boardJson, CancellationToken cancellationToken = default)
    {
        if (!Guid.TryParseExact(boardId, "N", out _))
        {
            throw new ArgumentException("Invalid board id.", nameof(boardId));
        }

        var header = BoardJsonHeader.Parse(boardJson);
        header.EnsureSupported();
        var assetDir = paths.SessionAssets(boardId);
        var present = new List<(string Id, string FilePath)>();
        var missing = new List<string>();
        foreach (var id in header.AssetIds)
        {
            var file = Path.Combine(assetDir, id + ".png");
            if (File.Exists(file))
            {
                present.Add((id, file));
            }
            else
            {
                missing.Add(id);
                logger.Write(LogLevel.Warning, $"Asset {id} is referenced by the board but missing from its session; not saved.");
            }
        }

        var full = Path.GetFullPath(path);
        await AtomicFile.WriteAsync(full, stream => BoardArchive.WriteAsync(stream, boardJson, present, cancellationToken), cancellationToken).ConfigureAwait(false);
        return new SaveResult(full, missing);
    }

    /// <summary>Deletes the session folder of a board (when its window closes). Never throws.</summary>
    public void DiscardSession(string boardId)
    {
        if (!Guid.TryParseExact(boardId, "N", out _))
        {
            return;
        }

        try
        {
            var dir = paths.SessionFolder(boardId);
            if (Directory.Exists(dir))
            {
                Directory.Delete(dir, recursive: true);
            }
        }
        catch (IOException ex)
        {
            logger.Write(LogLevel.Warning, $"Could not delete session {boardId}: {ex.Message}");
        }
        catch (UnauthorizedAccessException ex)
        {
            logger.Write(LogLevel.Warning, $"Could not delete session {boardId}: {ex.Message}");
        }
    }

    private static void RequireId(string boardId, string assetId)
    {
        if (!Guid.TryParseExact(boardId, "N", out _))
        {
            throw new ArgumentException("Invalid board id.", nameof(boardId));
        }

        if (!BoardJsonHeader.AssetIdPattern.IsMatch(assetId))
        {
            throw new ArgumentException("Invalid asset id.", nameof(assetId));
        }
    }
}

public sealed record OpenedBoard(string BoardId, string Path, string Json, IReadOnlyList<string> AssetIds);

public sealed record SaveResult(string Path, IReadOnlyList<string> MissingAssetIds);
