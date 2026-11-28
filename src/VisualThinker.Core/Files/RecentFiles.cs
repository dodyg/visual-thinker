using System.Text.Json;
using VisualThinker.Core.Logging;

namespace VisualThinker.Core.Files;

public sealed record RecentEntry(string Path, string Name, DateTimeOffset LastOpenedUtc, bool Exists);

/// <summary>
/// The list of recently opened boards: at most 10, most recent first, one entry per full path (compared without regard
/// to case, as on Windows). <c>Exists</c> is worked out when the list is read.
/// </summary>
public sealed class RecentFiles(string storePath, TimeProvider? time = null, ILog? log = null) : IDisposable
{
    public const int MaxEntries = 10;

    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    private readonly TimeProvider clock = time ?? TimeProvider.System;
    private readonly ILog logger = log ?? NullLog.Instance;
    private readonly SemaphoreSlim gate = new(1, 1);

    private sealed record Stored(string Path, DateTimeOffset LastOpenedUtc);

    public void Dispose() => gate.Dispose();

    public async Task AddAsync(string path, CancellationToken cancellationToken = default)
    {
        var full = System.IO.Path.GetFullPath(path);
        await gate.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            var list = await ReadAsync(cancellationToken).ConfigureAwait(false);
            list.RemoveAll(e => string.Equals(e.Path, full, StringComparison.OrdinalIgnoreCase));
            list.Insert(0, new Stored(full, clock.GetUtcNow()));
            if (list.Count > MaxEntries)
            {
                list.RemoveRange(MaxEntries, list.Count - MaxEntries);
            }

            await WriteAsync(list, cancellationToken).ConfigureAwait(false);
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task RemoveAsync(string path, CancellationToken cancellationToken = default)
    {
        var full = System.IO.Path.GetFullPath(path);
        await gate.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            var list = await ReadAsync(cancellationToken).ConfigureAwait(false);
            if (list.RemoveAll(e => string.Equals(e.Path, full, StringComparison.OrdinalIgnoreCase)) > 0)
            {
                await WriteAsync(list, cancellationToken).ConfigureAwait(false);
            }
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task<IReadOnlyList<RecentEntry>> ListAsync(CancellationToken cancellationToken = default)
    {
        await gate.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            var list = await ReadAsync(cancellationToken).ConfigureAwait(false);
            return [.. list.Select(e => new RecentEntry(e.Path, System.IO.Path.GetFileNameWithoutExtension(e.Path), e.LastOpenedUtc, File.Exists(e.Path)))];
        }
        finally
        {
            gate.Release();
        }
    }

    private async Task<List<Stored>> ReadAsync(CancellationToken cancellationToken)
    {
        if (!File.Exists(storePath))
        {
            return [];
        }

        try
        {
            var text = await File.ReadAllTextAsync(storePath, cancellationToken).ConfigureAwait(false);
            return JsonSerializer.Deserialize<List<Stored>>(text, Options) ?? [];
        }
        catch (JsonException ex)
        {
            logger.Write(LogLevel.Warning, $"recent.json is corrupt, starting an empty list: {ex.Message}");
            return [];
        }
    }

    private Task WriteAsync(List<Stored> list, CancellationToken cancellationToken) =>
        AtomicFile.WriteAllTextAsync(storePath, JsonSerializer.Serialize(list, Options), cancellationToken);
}
