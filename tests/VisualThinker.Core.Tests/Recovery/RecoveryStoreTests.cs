using VisualThinker.Core.Paths;
using VisualThinker.Core.Recovery;
using VisualThinker.Core.Tests.TestSupport;

namespace VisualThinker.Core.Tests.Recovery;

public class RecoveryStoreTests : TempFolderTests
{
    private AppPaths NewPaths()
    {
        var paths = new AppPaths(PathIn("app"));
        paths.EnsureCreated();
        return paths;
    }

    private static string Id() => Guid.NewGuid().ToString("N");

    private static void Seed(RecoveryStore store, string id, DateTimeOffset saved, string? original = null, string name = "Untitled")
    {
        File.WriteAllText(store.BoardFile(id), "zip");
        File.WriteAllText(store.MetaFile(id), RecoveryStore.SerializeMeta(new RecoveryMeta(original, saved, name)));
    }

    [Test]
    public async Task List_ReturnsCompleteCopiesNewestFirst()
    {
        var store = new RecoveryStore(NewPaths());
        var older = Id();
        var newer = Id();
        Seed(store, older, new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero), name: "Old");
        Seed(store, newer, new DateTimeOffset(2026, 2, 1, 0, 0, 0, TimeSpan.Zero), original: @"C:\x\a.board", name: "New");

        var list = store.List();
        using (Assert.Multiple())
        {
            await Assert.That(list.Count).IsEqualTo(2);
            await Assert.That(list[0].BoardId).IsEqualTo(newer);
            await Assert.That(list[0].OriginalPath).IsEqualTo(@"C:\x\a.board");
            await Assert.That(list[0].DisplayName).IsEqualTo("New");
            await Assert.That(list[1].BoardId).IsEqualTo(older);
        }
    }

    [Test]
    public async Task List_IgnoresHalfWrittenCorruptAndForeignFiles()
    {
        var paths = NewPaths();
        var store = new RecoveryStore(paths);
        var onlyMeta = Id();
        File.WriteAllText(store.MetaFile(onlyMeta), RecoveryStore.SerializeMeta(new RecoveryMeta(null, DateTimeOffset.UtcNow, "x")));
        var onlyBoard = Id();
        File.WriteAllText(store.BoardFile(onlyBoard), "zip");
        var corrupt = Id();
        File.WriteAllText(store.BoardFile(corrupt), "zip");
        File.WriteAllText(store.MetaFile(corrupt), "{ not json");
        File.WriteAllText(Path.Combine(paths.Recovery, "notes.meta.json"), "{}");
        await Assert.That(store.List().Count).IsEqualTo(0);
    }

    [Test]
    public async Task Discard_RemovesBoardAndMeta_AndIgnoresBadIds()
    {
        var store = new RecoveryStore(NewPaths());
        var id = Id();
        Seed(store, id, DateTimeOffset.UtcNow);
        store.Discard("../../etc");
        store.Discard(id);
        using (Assert.Multiple())
        {
            await Assert.That(File.Exists(store.BoardFile(id))).IsFalse();
            await Assert.That(File.Exists(store.MetaFile(id))).IsFalse();
            await Assert.That(store.List().Count).IsEqualTo(0);
        }
    }

    [Test]
    public async Task CleanStaleSessions_DeletesOldOrphansOnly()
    {
        var paths = NewPaths();
        var store = new RecoveryStore(paths);
        var now = DateTimeOffset.UtcNow;
        var oldOrphan = Id();
        var oldNeeded = Id();
        var fresh = Id();
        foreach (var id in new[] { oldOrphan, oldNeeded, fresh })
        {
            Directory.CreateDirectory(paths.SessionAssets(id));
        }

        Directory.SetLastWriteTimeUtc(paths.SessionFolder(oldOrphan), now.UtcDateTime.AddDays(-8));
        Directory.SetLastWriteTimeUtc(paths.SessionFolder(oldNeeded), now.UtcDateTime.AddDays(-8));
        Seed(store, oldNeeded, now); // a recovery copy still refers to this session

        var removed = store.CleanStaleSessions(TimeSpan.FromDays(7), now);
        using (Assert.Multiple())
        {
            await Assert.That(removed).IsEqualTo(1);
            await Assert.That(Directory.Exists(paths.SessionFolder(oldOrphan))).IsFalse();
            await Assert.That(Directory.Exists(paths.SessionFolder(oldNeeded))).IsTrue();
            await Assert.That(Directory.Exists(paths.SessionFolder(fresh))).IsTrue();
        }
    }
}
