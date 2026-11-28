using VisualThinker.Core.Files;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Paths;
using VisualThinker.Core.Settings;
using VisualThinker.Core.Tests.TestSupport;

namespace VisualThinker.Core.Tests.Settings;

public class SettingsStoreTests : TempFolderTests
{
    [Test]
    public async Task LoadAsync_NoFile_ReturnsDefaults()
    {
        using var store = new SettingsStore(PathIn("settings.json"));
        var s = await store.LoadAsync();
        using (Assert.Multiple())
        {
            await Assert.That(s.Theme).IsEqualTo("system");
            await Assert.That(s.Language).IsEqualTo("en");
            await Assert.That(s.GridByDefault).IsTrue();
            await Assert.That(s.MinimapByDefault).IsFalse();
            await Assert.That(s.RecentColors.Count).IsEqualTo(0);
        }
    }

    [Test]
    public async Task SaveAsync_ThenLoadAsync_RoundTrips()
    {
        using var store = new SettingsStore(PathIn("sub/settings.json"));
        await store.SaveAsync(new AppSettings
        {
            Theme = "dark",
            Language = "ar",
            RecentColors = ["#112233", "#AABBCC"],
            LastExportOptionsJson = """{"scale":2}""",
            GridByDefault = false,
            MinimapByDefault = true,
        });

        var s = await store.LoadAsync();

        using (Assert.Multiple())
        {
            await Assert.That(s.Theme).IsEqualTo("dark");
            await Assert.That(s.Language).IsEqualTo("ar");
            await Assert.That(s.RecentColors).IsEquivalentTo(["#112233", "#AABBCC"]);
            await Assert.That(s.LastExportOptionsJson).IsEqualTo("""{"scale":2}""");
            await Assert.That(s.GridByDefault).IsFalse();
            await Assert.That(s.MinimapByDefault).IsTrue();
        }
    }

    [Test]
    public async Task LoadAsync_CorruptFile_UsesDefaultsLogsAndKeepsACopy()
    {
        var path = PathIn("settings.json");
        await File.WriteAllTextAsync(path, "{ this is not json");
        var log = new RecordingLog();
        using var store = new SettingsStore(path, log);

        var s = await store.LoadAsync();

        using (Assert.Multiple())
        {
            await Assert.That(s.Theme).IsEqualTo("system");
            await Assert.That(log.Entries.Any(e => e.Level == LogLevel.Warning)).IsTrue();
            await Assert.That(File.Exists(path + ".corrupt")).IsTrue();
            await Assert.That(File.Exists(path)).IsFalse();
        }
    }

    [Test]
    public async Task LoadAsync_UnknownFieldsAndNullJson_AreTolerated()
    {
        var path = PathIn("settings.json");
        await File.WriteAllTextAsync(path, """{"theme":"light","somethingNew":42}""");
        using var store = new SettingsStore(path);
        await Assert.That((await store.LoadAsync()).Theme).IsEqualTo("light");

        await File.WriteAllTextAsync(path, "null");
        await Assert.That((await store.LoadAsync()).Theme).IsEqualTo("system");
    }
}

public class RecentFilesTests : TempFolderTests
{
    private RecentFiles Create(FakeTime? time = null, RecordingLog? log = null) =>
        new(PathIn("recent.json"), time ?? new FakeTime(new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero)), log);

    private async Task<string> Touch(string name)
    {
        var p = PathIn(name);
        await File.WriteAllTextAsync(p, "x");
        return p;
    }

    [Test]
    public async Task ListAsync_MostRecentFirst_WithNameAndExists()
    {
        var time = new FakeTime(new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero));
        using var recent = Create(time);
        var a = await Touch("alpha.board");
        var b = await Touch("beta.board");
        await recent.AddAsync(a);
        time.Advance(TimeSpan.FromMinutes(1));
        await recent.AddAsync(b);
        File.Delete(a);

        var list = await recent.ListAsync();

        using (Assert.Multiple())
        {
            await Assert.That(list.Select(e => e.Name)).IsEquivalentTo(new[] { "beta", "alpha" });
            await Assert.That(list[0].Exists).IsTrue();
            await Assert.That(list[1].Exists).IsFalse();
            await Assert.That(list[0].LastOpenedUtc).IsGreaterThan(list[1].LastOpenedUtc);
        }
    }

    [Test]
    public async Task AddAsync_SamePathDifferentCase_MovesToTopWithoutDuplicating()
    {
        using var recent = Create();
        var a = await Touch("Case.board");
        await recent.AddAsync(a);
        await recent.AddAsync(await Touch("other.board"));
        await recent.AddAsync(a.ToUpperInvariant());

        var list = await recent.ListAsync();

        await Assert.That(list.Count).IsEqualTo(2);
        await Assert.That(list[0].Path).IsEqualTo(a.ToUpperInvariant());
    }

    [Test]
    public async Task AddAsync_MoreThanTen_KeepsTheNewestTen()
    {
        using var recent = Create();
        for (var i = 0; i < 13; i++)
        {
            await recent.AddAsync(await Touch($"f{i}.board"));
        }

        var list = await recent.ListAsync();

        using (Assert.Multiple())
        {
            await Assert.That(list.Count).IsEqualTo(RecentFiles.MaxEntries);
            await Assert.That(list[0].Name).IsEqualTo("f12");
            await Assert.That(list[^1].Name).IsEqualTo("f3");
        }
    }

    [Test]
    public async Task RemoveAsync_RemovesOnlyThatEntry()
    {
        using var recent = Create();
        var a = await Touch("a.board");
        var b = await Touch("b.board");
        await recent.AddAsync(a);
        await recent.AddAsync(b);

        await recent.RemoveAsync(a);
        await recent.RemoveAsync(PathIn("unknown.board"));

        await Assert.That((await recent.ListAsync()).Select(e => e.Name)).IsEquivalentTo(new[] { "b" });
    }

    [Test]
    public async Task ListAsync_CorruptStore_StartsEmptyAndLogs()
    {
        await File.WriteAllTextAsync(PathIn("recent.json"), "[[[");
        var log = new RecordingLog();
        using var recent = Create(log: log);

        await Assert.That((await recent.ListAsync()).Count).IsEqualTo(0);
        await Assert.That(log.Entries.Count).IsEqualTo(1);
    }

    [Test]
    public async Task AddAsync_ConcurrentCalls_DoNotLoseEntries()
    {
        using var recent = Create();
        var files = new List<string>();
        for (var i = 0; i < 8; i++)
        {
            files.Add(await Touch($"c{i}.board"));
        }

        await Task.WhenAll(files.Select(f => recent.AddAsync(f)));

        await Assert.That((await recent.ListAsync()).Count).IsEqualTo(8);
    }
}

public class AppPathsAndLogTests : TempFolderTests
{
    [Test]
    public async Task AppPaths_UsesTheInjectedRootAndCreatesFolders()
    {
        var paths = new AppPaths(PathIn("data"));
        paths.EnsureCreated();
        using (Assert.Multiple())
        {
            await Assert.That(paths.Recovery).IsEqualTo(PathIn("data/Recovery").Replace('/', Path.DirectorySeparatorChar));
            await Assert.That(Directory.Exists(paths.Sessions)).IsTrue();
            await Assert.That(Directory.Exists(paths.Logs)).IsTrue();
            await Assert.That(paths.SettingsFile).EndsWith("settings.json");
            await Assert.That(paths.SessionAssets("abc")).EndsWith(Path.Combine("abc", "assets"));
        }
    }

    [Test]
    public async Task AppPaths_Default_LivesUnderLocalAppData()
    {
        await Assert.That(AppPaths.Default().Root).Contains(ProductInfo.Name);
    }

    [Test]
    public async Task FileLog_RollsAtTheSizeLimitKeepingThreeFiles()
    {
        var log = new FileLog(Root, maxBytes: 200);
        for (var i = 0; i < 40; i++)
        {
            log.Write(LogLevel.Info, $"line number {i} with some padding text");
        }

        var files = Directory.GetFiles(Root, "app*.log").Select(f => Path.GetFileName(f)!).Order().ToArray();
        using (Assert.Multiple())
        {
            await Assert.That(files).IsEquivalentTo(new[] { "app.1.log", "app.2.log", "app.log" });
            await Assert.That(new FileInfo(PathIn("app.log")).Length).IsLessThanOrEqualTo(200);
            await Assert.That(await File.ReadAllTextAsync(PathIn("app.log"))).Contains("line number 39");
        }
    }

    [Test]
    public async Task FileLog_WritesTimestampLevelAndSingleLineMessages()
    {
        var time = new FakeTime(new DateTimeOffset(2026, 3, 4, 5, 6, 7, TimeSpan.Zero));
        var log = new FileLog(Root, time);
        log.Write(LogLevel.Error, "first\nsecond");

        var text = await File.ReadAllTextAsync(PathIn("app.log"));
        await Assert.That(text).StartsWith("2026-03-04T05:06:07.000Z [Error] first second");
    }

    [Test]
    public async Task FileLog_UnwritableLocation_NeverThrows()
    {
        var blocker = PathIn("file-not-folder");
        await File.WriteAllTextAsync(blocker, "x");
        var log = new FileLog(Path.Combine(blocker, "logs")); // a file is in the way of the directory
        log.Write(LogLevel.Info, "ignored");
        NullLog.Instance.Write(LogLevel.Debug, "ignored");
        await Assert.That(File.Exists(blocker)).IsTrue();
    }
}
