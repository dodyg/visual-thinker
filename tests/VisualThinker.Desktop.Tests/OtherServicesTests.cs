using VisualThinker.Core.Files;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Settings;
using VisualThinker.Desktop.Composition;
using VisualThinker.Desktop.Rpc;
using VisualThinker.Desktop.Rpc.Dtos;

namespace VisualThinker.Desktop.Tests;

public class SettingsServiceTests : TempFolderTests
{
    [Test]
    public async Task GetSettings_Defaults_ThenSetSettings_Persists()
    {
        using var store = new SettingsStore(PathIn("settings.json"));
        var service = new SettingsService(store);

        var defaults = (await service.GetSettingsAsync(new GetSettingsRequest(), default)).Settings;
        var saved = await service.SetSettingsAsync(
            new SetSettingsRequest(new AppSettingsDto("dark", "ar", ["#112233"], """{"scale":3}""", false, true)),
            default);
        var reloaded = (await service.GetSettingsAsync(new GetSettingsRequest(), default)).Settings;

        using (Assert.Multiple())
        {
            await Assert.That(defaults.Theme).IsEqualTo("system");
            await Assert.That(saved.Settings.Theme).IsEqualTo("dark");
            await Assert.That(reloaded.Language).IsEqualTo("ar");
            await Assert.That(reloaded.RecentColors).IsEquivalentTo(["#112233"]);
            await Assert.That(reloaded.LastExportOptionsJson).IsEqualTo("""{"scale":3}""");
            await Assert.That(reloaded.GridByDefault).IsFalse();
            await Assert.That(reloaded.MinimapByDefault).IsTrue();
        }
    }

    [Test]
    public async Task SetSettings_NormalisesBadValues()
    {
        using var store = new SettingsStore(PathIn("settings.json"));
        var service = new SettingsService(store);
        var colors = new[] { "#AABBCC", "red", "#12", "#00ff00", "#000001", "#000002", "#000003", "#000004", "#000005", "#000006", "#000007" };

        var r = (await service.SetSettingsAsync(
            new SetSettingsRequest(new AppSettingsDto("neon", " ", colors, new string('x', 5000), true, false)),
            default)).Settings;

        using (Assert.Multiple())
        {
            await Assert.That(r.Theme).IsEqualTo("system");
            await Assert.That(r.Language).IsEqualTo("en");
            await Assert.That(r.RecentColors.Count).IsEqualTo(8);
            await Assert.That(r.RecentColors).DoesNotContain("red");
            await Assert.That(r.LastExportOptionsJson).IsNull();
        }
    }
}

public class AppServiceTests
{
    [Test]
    [Arguments("debug", LogLevel.Debug)]
    [Arguments("WARN", LogLevel.Warning)]
    [Arguments("warning", LogLevel.Warning)]
    [Arguments("error", LogLevel.Error)]
    [Arguments("info", LogLevel.Info)]
    [Arguments("whatever", LogLevel.Info)]
    public async Task Log_MapsLevelsAndPrefixesTheMessage(string level, LogLevel expected)
    {
        var log = new RecordingLog();
        var service = new AppService(log, new FakeShell());
        await service.LogAsync(new LogRequest(level, "hello"));
        await Assert.That(log.Entries.Single()).IsEqualTo((expected, "[ui] hello"));
    }

    [Test]
    public async Task Log_TruncatesLongMessages()
    {
        var log = new RecordingLog();
        var service = new AppService(log, new FakeShell());
        await service.LogAsync(new LogRequest("info", new string('a', 10_000)));
        await Assert.That(log.Entries.Single().Message.Length).IsEqualTo("[ui] ".Length + 2000);
    }

    [Test]
    [Arguments("https://example.com/a?b=c")]
    [Arguments("http://example.com")]
    public async Task OpenLink_WebAddresses_AreOpened(string url)
    {
        var shell = new FakeShell();
        var r = await new AppService(new RecordingLog(), shell).OpenLinkAsync(new OpenLinkRequest(url), default);
        using (Assert.Multiple())
        {
            await Assert.That(r.Status).IsEqualTo("ok");
            await Assert.That(shell.Links.Single().ToString()).IsEqualTo(new Uri(url).ToString());
        }
    }

    [Test]
    [Arguments("file:///C:/Windows/System32/calc.exe")]
    [Arguments("javascript:alert(1)")]
    [Arguments("mailto:a@b.c")]
    [Arguments("ftp://example.com/x")]
    [Arguments("https://user:pass@example.com/")]
    [Arguments("not a url")]
    [Arguments("")]
    [Arguments("\\\\server\\share\\x")]
    public async Task OpenLink_AnythingElse_IsRefusedWithoutCallingTheShell(string url)
    {
        var shell = new FakeShell();
        var r = await new AppService(new RecordingLog(), shell).OpenLinkAsync(new OpenLinkRequest(url), default);
        await Assert.That(r.Status).IsEqualTo("error");
        await Assert.That(shell.Links.Count).IsEqualTo(0);
    }

    [Test]
    public async Task OpenLink_WhenTheShellFails_ReportsError()
    {
        var shell = new FakeShell { LinksSucceed = false };
        var r = await new AppService(new RecordingLog(), shell).OpenLinkAsync(new OpenLinkRequest("https://example.com"), default);
        await Assert.That(r.Status).IsEqualTo("error");
    }
}

public class RpcErrorsTests
{
    [Test]
    public async Task Map_KnownExceptions_BecomeCodes()
    {
        using (Assert.Multiple())
        {
            await Assert.That(RpcErrors.Map(new BoardException(BoardException.TooNew, "x"))!.Code).IsEqualTo("board:too_new");
            await Assert.That(RpcErrors.Map(new FileNotFoundException())!.Code).IsEqualTo("board:not_found");
            await Assert.That(RpcErrors.Map(new DirectoryNotFoundException())!.Code).IsEqualTo("board:not_found");
            await Assert.That(RpcErrors.Map(new UnauthorizedAccessException())!.Code).IsEqualTo("board:access_denied");
            await Assert.That(RpcErrors.Map(new IOException())!.Code).IsEqualTo("board:io");
            await Assert.That(RpcErrors.Map(new InvalidOperationException())).IsNull();
        }
    }

    [Test]
    public async Task CatchAsync_MapsExpectedAndRethrowsTheRest()
    {
        var mapped = await RpcErrors.CatchAsync(() => throw new IOException("disk"));
        var none = await RpcErrors.CatchAsync(() => Task.CompletedTask);
        await Assert.That(mapped!.Code).IsEqualTo("board:io");
        await Assert.That(none).IsNull();
        await Assert.That(async () => await RpcErrors.CatchAsync(() => throw new InvalidOperationException("bug"))).Throws<InvalidOperationException>();
    }
}

public class AppCompositionTests : TempFolderTests
{
    [Test]
    public async Task Create_BuildsTheGraphAndCreatesTheFolders()
    {
        var paths = new VisualThinker.Core.Paths.AppPaths(PathIn("data"));
        var services = AppComposition.Create([], paths);
        using (Assert.Multiple())
        {
            await Assert.That(Directory.Exists(paths.Recovery)).IsTrue();
            await Assert.That(services.Startup.Take()).IsNull();
            await Assert.That(services.Boards).IsNotNull();
        }

        services.Settings.Dispose();
        services.Recent.Dispose();
    }

    [Test]
    public async Task Create_ExistingBoardArgument_BecomesTheStartupFileOnce()
    {
        var file = PathIn("double-click.board");
        await File.WriteAllTextAsync(file, "x");
        var services = AppComposition.Create(["--other", file, PathIn("missing.board")], new VisualThinker.Core.Paths.AppPaths(PathIn("data")));

        await Assert.That(services.Startup.Take()).IsEqualTo(file);
        await Assert.That(services.Startup.Take()).IsNull();
        services.Settings.Dispose();
        services.Recent.Dispose();
    }
}
