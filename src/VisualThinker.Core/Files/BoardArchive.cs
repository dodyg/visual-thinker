using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;

namespace VisualThinker.Core.Files;

/// <summary>
/// The <c>.board</c> container: a ZIP with <c>board.json</c> (deflate) and <c>assets/&lt;id&gt;.png</c> (stored).
/// Reading is defensive: entry counts and sizes are limited and only the two known name shapes are read, so a hostile
/// archive cannot escape the target folder or exhaust memory or disk.
/// </summary>
public static partial class BoardArchive
{
    public const int MaxEntries = 2000;
    public const long MaxBoardJsonBytes = 64L * 1024 * 1024;
    public const long MaxAssetBytes = 32L * 1024 * 1024;
    public const long MaxTotalBytes = 512L * 1024 * 1024;

    public const string BoardEntry = "board.json";

    [GeneratedRegex(@"^assets/(?<id>[A-Za-z0-9_-]{6,32})\.png$")]
    private static partial Regex AssetEntryPattern { get; }

    public static string AssetEntryName(string id) => $"assets/{id}.png";

    /// <summary>Writes a board file. <paramref name="assets"/> pairs an asset id with the PNG file that holds it.</summary>
    public static async Task WriteAsync(
        Stream output,
        string boardJson,
        IEnumerable<(string Id, string FilePath)> assets,
        CancellationToken cancellationToken = default)
    {
        using var zip = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true, entryNameEncoding: Encoding.UTF8);
        var json = zip.CreateEntry(BoardEntry, CompressionLevel.Optimal);
        await using (var s = await json.OpenAsync(cancellationToken).ConfigureAwait(false))
        {
            await s.WriteAsync(Encoding.UTF8.GetBytes(boardJson), cancellationToken).ConfigureAwait(false);
        }

        foreach (var (id, file) in assets)
        {
            if (!BoardJsonHeader.AssetIdPattern.IsMatch(id))
            {
                throw new ArgumentException($"Invalid asset id: {id}", nameof(assets));
            }

            // PNG data is already compressed, so assets are stored.
            var entry = zip.CreateEntry(AssetEntryName(id), CompressionLevel.NoCompression);
            await using var target = await entry.OpenAsync(cancellationToken).ConfigureAwait(false);
            await using var source = File.OpenRead(file);
            await source.CopyToAsync(target, cancellationToken).ConfigureAwait(false);
        }
    }

    /// <summary>
    /// Reads a board file. The JSON is returned; assets named in the archive are extracted to
    /// <paramref name="assetDirectory"/> as <c>&lt;id&gt;.png</c>. Throws <see cref="BoardException"/> for files that are
    /// not valid boards, are too new, or break the limits.
    /// </summary>
    public static async Task<ArchiveContents> ExtractAsync(Stream input, string assetDirectory, CancellationToken cancellationToken = default)
    {
        ZipArchive zip;
        try
        {
            zip = new ZipArchive(input, ZipArchiveMode.Read, leaveOpen: true, entryNameEncoding: Encoding.UTF8);
        }
        catch (InvalidDataException ex)
        {
            throw new BoardException(BoardException.Corrupt, "The file is not a valid board (not a ZIP archive).", ex);
        }

        using (zip)
        {
            if (zip.Entries.Count > MaxEntries)
            {
                throw new BoardException(BoardException.TooLarge, $"The board has more than {MaxEntries} entries.");
            }

            var jsonEntry = zip.Entries.FirstOrDefault(e => e.FullName == BoardEntry)
                ?? throw new BoardException(BoardException.Corrupt, "The file has no board.json.");
            if (jsonEntry.Length > MaxBoardJsonBytes)
            {
                throw new BoardException(BoardException.TooLarge, "board.json is too large.");
            }

            var jsonBytes = await ReadLimitedAsync(jsonEntry, MaxBoardJsonBytes, cancellationToken).ConfigureAwait(false);
            var header = BoardJsonHeader.Parse(jsonBytes);
            header.EnsureSupported();

            Directory.CreateDirectory(assetDirectory);
            long total = jsonBytes.Length;
            var extracted = new List<string>();
            foreach (var entry in zip.Entries)
            {
                // Only exact, known names are read; everything else (including traversal attempts) is ignored.
                var match = AssetEntryPattern.Match(entry.FullName);
                if (!match.Success)
                {
                    continue;
                }

                var id = match.Groups["id"].Value;
                if (entry.Length > MaxAssetBytes)
                {
                    throw new BoardException(BoardException.TooLarge, $"Asset {id} is too large.");
                }

                total += entry.Length;
                if (total > MaxTotalBytes)
                {
                    throw new BoardException(BoardException.TooLarge, "The board is too large.");
                }

                var path = Path.Combine(assetDirectory, id + ".png");
                await using var source = await entry.OpenAsync(cancellationToken).ConfigureAwait(false);
                await using var target = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.None);
                await CopyLimitedAsync(source, target, MaxAssetBytes, cancellationToken).ConfigureAwait(false);
                extracted.Add(id);
            }

            return new ArchiveContents(Encoding.UTF8.GetString(jsonBytes), header, extracted);
        }
    }

    private static async Task<byte[]> ReadLimitedAsync(ZipArchiveEntry entry, long limit, CancellationToken ct)
    {
        await using var s = await entry.OpenAsync(ct).ConfigureAwait(false);
        using var ms = new MemoryStream();
        await CopyLimitedAsync(s, ms, limit, ct).ConfigureAwait(false);
        return ms.ToArray();
    }

    /// <summary>Copies at most <paramref name="limit"/> bytes: the declared entry size is not trusted.</summary>
    private static async Task CopyLimitedAsync(Stream source, Stream target, long limit, CancellationToken ct)
    {
        var buffer = new byte[81920];
        long copied = 0;
        int read;
        while ((read = await source.ReadAsync(buffer, ct).ConfigureAwait(false)) > 0)
        {
            copied += read;
            if (copied > limit)
            {
                throw new BoardException(BoardException.TooLarge, "An entry is larger than its declared size or the limit.");
            }

            await target.WriteAsync(buffer.AsMemory(0, read), ct).ConfigureAwait(false);
        }
    }
}

public sealed record ArchiveContents(string Json, BoardJsonHeader Header, IReadOnlyList<string> ExtractedAssetIds);
