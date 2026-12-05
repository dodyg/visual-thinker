using System.Text.Json;
using VisualThinker.Core.Files;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Paths;

namespace VisualThinker.Core.Recovery;

/// <summary>What is stored next to a recovery copy: <c>Recovery\&lt;boardId&gt;.meta.json</c>.</summary>
public sealed record RecoveryMeta(string? OriginalPath, DateTimeOffset SavedUtc, string DisplayName);

/// <summary>A recovery copy left behind by a window that did not close cleanly.</summary>
public sealed record RecoveredBoard(string BoardId, string FilePath, string? OriginalPath, DateTimeOffset SavedUtc, string DisplayName);

/// <summary>
/// The recovery folder (P5-02): each untitled board with unsaved work has <c>&lt;boardId&gt;.board</c> plus a meta file
/// there. A clean close deletes both; after a crash they are found here on the next start, and the user restores or
/// discards them.
/// </summary>
public sealed class RecoveryStore(AppPaths paths, ILog? log = null)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly ILog logger = log ?? NullLog.Instance;

    public string BoardFile(string boardId) => Path.Combine(paths.Recovery, boardId + ProductInfo.FileExtension);

    public string MetaFile(string boardId) => Path.Combine(paths.Recovery, boardId + ".meta.json");

    public static string SerializeMeta(RecoveryMeta meta) => JsonSerializer.Serialize(meta, Json);

    /// <summary>The recovery copies that have both a board file and readable meta, newest first. Anything else is ignored.</summary>
    public IReadOnlyList<RecoveredBoard> List()
    {
        if (!Directory.Exists(paths.Recovery))
        {
            return [];
        }

        var found = new List<RecoveredBoard>();
        foreach (var metaPath in Directory.EnumerateFiles(paths.Recovery, "*.meta.json"))
        {
            var id = Path.GetFileName(metaPath)[..^".meta.json".Length];
            if (!Guid.TryParseExact(id, "N", out _) || !File.Exists(BoardFile(id)))
            {
                continue;
            }

            try
            {
                var meta = JsonSerializer.Deserialize<RecoveryMeta>(File.ReadAllText(metaPath), Json);
                if (meta is not null)
                {
                    found.Add(new RecoveredBoard(id, BoardFile(id), meta.OriginalPath, meta.SavedUtc, meta.DisplayName));
                }
            }
            catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
            {
                logger.Write(LogLevel.Warning, $"Recovery meta {id} is unreadable: {ex.Message}");
            }
        }

        return [.. found.OrderByDescending(r => r.SavedUtc)];
    }

    /// <summary>Deletes a recovery copy (board file and meta). Never throws; a leftover is offered again next start.</summary>
    public bool Discard(string boardId)
    {
        if (!Guid.TryParseExact(boardId, "N", out _))
        {
            return false;
        }

        foreach (var file in new[] { BoardFile(boardId), MetaFile(boardId) })
        {
            try
            {
                File.Delete(file);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                logger.Write(LogLevel.Warning, $"Could not delete {file}: {ex.Message}");
                return false;
            }
        }
        return true;
    }

    /// <summary>
    /// Deletes session folders that no recovery copy needs and that nothing has touched for <paramref name="maxAge"/>
    /// (left behind by crashes). Returns how many were deleted.
    /// </summary>
    public int CleanStaleSessions(TimeSpan maxAge, DateTimeOffset now)
    {
        if (!Directory.Exists(paths.Sessions))
        {
            return 0;
        }

        var keep = List().Select(r => r.BoardId).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var removed = 0;
        foreach (var dir in Directory.EnumerateDirectories(paths.Sessions))
        {
            var id = Path.GetFileName(dir);
            if (keep.Contains(id) || now - new DateTimeOffset(Directory.GetLastWriteTimeUtc(dir), TimeSpan.Zero) < maxAge)
            {
                continue;
            }

            try
            {
                Directory.Delete(dir, recursive: true);
                removed++;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                logger.Write(LogLevel.Warning, $"Could not delete stale session {id}: {ex.Message}");
            }
        }

        return removed;
    }
}
