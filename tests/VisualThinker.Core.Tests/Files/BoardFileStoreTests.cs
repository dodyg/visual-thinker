using VisualThinker.Core.Files;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Paths;
using VisualThinker.Core.Tests.TestSupport;

namespace VisualThinker.Core.Tests.Files;

public class BoardFileStoreTests : TempFolderTests
{
    private const string TwoAssets = """{"schemaVersion":1,"assets":[{"id":"aaaaaa"},{"id":"bbbbbb"}]}""";

    private (BoardFileStore Store, AppPaths Paths, RecordingLog Log) Create()
    {
        var paths = new AppPaths(PathIn("app"));
        var log = new RecordingLog();
        return (new BoardFileStore(paths, log), paths, log);
    }

    [Test]
    public async Task SaveAsync_ThenOpenAsync_RoundTripsJsonAndAssets()
    {
        var (store, paths, _) = Create();
        var id = store.CreateSession();
        await store.AddAssetAsync(id, "aaaaaa", new byte[] { 1, 2 });
        await store.AddAssetAsync(id, "bbbbbb", new byte[] { 3 });
        var file = PathIn("my.board");

        var saved = await store.SaveAsync(id, file, TwoAssets);
        var opened = await store.OpenAsync(file);

        using (Assert.Multiple())
        {
            await Assert.That(saved.MissingAssetIds.Count).IsEqualTo(0);
            await Assert.That(opened.Json).IsEqualTo(TwoAssets);
            await Assert.That(opened.AssetIds).IsEquivalentTo(["aaaaaa", "bbbbbb"]);
            await Assert.That(opened.BoardId).IsNotEqualTo(id);
            await Assert.That(await store.ReadAssetAsync(opened.BoardId, "aaaaaa")).IsEquivalentTo(new byte[] { 1, 2 });
            await Assert.That(File.Exists(Path.Combine(paths.SessionAssets(opened.BoardId), "bbbbbb.png"))).IsTrue();
        }
    }

    [Test]
    public async Task SaveAsync_UnreferencedAssets_AreNotWritten()
    {
        var (store, _, _) = Create();
        var id = store.CreateSession();
        await store.AddAssetAsync(id, "aaaaaa", new byte[] { 1 });
        await store.AddAssetAsync(id, "zzzzzz", new byte[] { 2 }); // not referenced by the JSON
        var file = PathIn("x.board");

        await store.SaveAsync(id, file, """{"schemaVersion":1,"assets":[{"id":"aaaaaa"}]}""");
        var opened = await store.OpenAsync(file);

        await Assert.That(opened.AssetIds).IsEquivalentTo(["aaaaaa"]);
    }

    [Test]
    public async Task SaveAsync_ReferencedAssetMissingFromSession_IsReportedAndLogged()
    {
        var (store, _, log) = Create();
        var id = store.CreateSession();
        await store.AddAssetAsync(id, "aaaaaa", new byte[] { 1 });

        var result = await store.SaveAsync(id, PathIn("m.board"), TwoAssets);

        using (Assert.Multiple())
        {
            await Assert.That(result.MissingAssetIds).IsEquivalentTo(["bbbbbb"]);
            await Assert.That(log.Entries.Any(e => e.Level == LogLevel.Warning && e.Message.Contains("bbbbbb", StringComparison.Ordinal))).IsTrue();
        }
    }

    [Test]
    public async Task SaveAsync_TooNewSchemaOrBadJson_IsRefusedAndWritesNothing()
    {
        var (store, _, _) = Create();
        var id = store.CreateSession();
        var file = PathIn("no.board");

        var tooNew = await Assert.That(async () => await store.SaveAsync(id, file, """{"schemaVersion":5}""")).Throws<BoardException>();
        var corrupt = await Assert.That(async () => await store.SaveAsync(id, file, "{")).Throws<BoardException>();

        using (Assert.Multiple())
        {
            await Assert.That(tooNew!.Code).IsEqualTo(BoardException.TooNew);
            await Assert.That(corrupt!.Code).IsEqualTo(BoardException.Corrupt);
            await Assert.That(File.Exists(file)).IsFalse();
        }
    }

    [Test]
    public async Task OpenAsync_MissingFile_IsNotFound()
    {
        var (store, _, _) = Create();
        var ex = await Assert.That(async () => await store.OpenAsync(PathIn("nope.board"))).Throws<BoardException>();
        await Assert.That(ex!.Code).IsEqualTo(BoardException.NotFound);
    }

    [Test]
    public async Task OpenAsync_InvalidFile_LeavesNoSessionBehind()
    {
        var (store, paths, _) = Create();
        var bad = PathIn("bad.board");
        await File.WriteAllTextAsync(bad, "not a zip");

        await Assert.That(async () => await store.OpenAsync(bad)).Throws<BoardException>();

        var sessions = Directory.Exists(paths.Sessions) ? Directory.GetDirectories(paths.Sessions) : [];
        await Assert.That(sessions.Length).IsEqualTo(0);
    }

    [Test]
    public async Task SaveAsync_OverExistingFile_ReplacesItAtomically()
    {
        var (store, _, _) = Create();
        var id = store.CreateSession();
        var file = PathIn("again.board");
        await store.SaveAsync(id, file, """{"schemaVersion":1,"v":1}""");
        await store.SaveAsync(id, file, """{"schemaVersion":1,"v":2}""");

        var opened = await store.OpenAsync(file);

        await Assert.That(opened.Json).Contains("\"v\":2");
        await Assert.That(Directory.GetFiles(Root, "*.tmp-*").Length).IsEqualTo(0);
    }

    [Test]
    public async Task DiscardSession_DeletesTheFolder_AndIgnoresBadIds()
    {
        var (store, paths, _) = Create();
        var id = store.CreateSession();
        await store.AddAssetAsync(id, "aaaaaa", new byte[] { 1 });

        store.DiscardSession(id);
        store.DiscardSession("../../etc");
        store.DiscardSession(id);

        await Assert.That(Directory.Exists(paths.SessionFolder(id))).IsFalse();
    }

    [Test]
    public async Task AssetMethods_InvalidIds_AreRejected()
    {
        var (store, _, _) = Create();
        var id = store.CreateSession();
        await Assert.That(async () => await store.AddAssetAsync(id, "../evil", new byte[] { 1 })).Throws<ArgumentException>();
        await Assert.That(async () => await store.AddAssetAsync("not-a-guid", "aaaaaa", new byte[] { 1 })).Throws<ArgumentException>();
        await Assert.That(async () => await store.ReadAssetAsync(id, "..\\x")).Throws<ArgumentException>();
        await Assert.That(async () => await store.SaveAsync("not-a-guid", PathIn("z.board"), "{}")).Throws<ArgumentException>();
    }
}
