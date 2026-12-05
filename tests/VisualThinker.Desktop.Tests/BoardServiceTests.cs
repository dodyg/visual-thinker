using System.Text.Json;
using VisualThinker.Core.Files;
using VisualThinker.Desktop.Rpc.Dtos;

namespace VisualThinker.Desktop.Tests;

public class BoardServiceTests : TempFolderTests
{
    private const string Json = """{"schemaVersion":1,"assets":[],"items":[]}""";

    private static byte[] TinyPng() =>
        Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAAC56t6BAAAAEUlEQVR4nGP8z8Dwn4GBgYEBAA8CAgGH1ElAAAAAAElFTkSuQmCC");

    private async Task<(BoardHarness H, string BoardId)> StartUntitled()
    {
        var h = new BoardHarness(Root);
        var start = await h.Service.GetStartupBoardAsync(new GetStartupBoardRequest(), BoardHarness.Context, default);
        return (h, start.Board!.BoardId);
    }

    [Test]
    public async Task GetStartupBoard_NoFile_ReturnsAnEmptyUntitledBoard()
    {
        var h = new BoardHarness(Root);
        var r = await h.Service.GetStartupBoardAsync(new GetStartupBoardRequest(), BoardHarness.Context, default);
        using (Assert.Multiple())
        {
            await Assert.That(r.Status).IsEqualTo("ok");
            await Assert.That(r.Board!.BoardJson).IsEqualTo(string.Empty);
            await Assert.That(r.Board.Path).IsNull();
            await Assert.That(r.Board.DisplayName).IsEqualTo("Untitled");
            await Assert.That(r.Board.ReadOnlyUntilEdit).IsFalse();
            await Assert.That(r.Board.BoardId.Length).IsEqualTo(32);
        }
    }

    [Test]
    public async Task GetStartupBoard_WithFile_OpensItOnceWithItsAssets()
    {
        var seed = new BoardHarness(Root);
        var id = seed.Store.CreateSession();
        await seed.Store.AddAssetAsync(id, "asset-one", TinyPng());
        var file = PathIn("start.board");
        await seed.Store.SaveAsync(id, file, """{"schemaVersion":1,"assets":[{"id":"asset-one"}]}""");

        var h = new BoardHarness(Root, file);
        var first = await h.Service.GetStartupBoardAsync(new GetStartupBoardRequest(), BoardHarness.Context, default);
        var second = await h.Service.GetStartupBoardAsync(new GetStartupBoardRequest(), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(first.Board!.Path).IsEqualTo(file);
            await Assert.That(first.Board.DisplayName).IsEqualTo("start");
            await Assert.That(first.Board.ReadOnlyUntilEdit).IsTrue();
            await Assert.That(first.Board.Assets.Count).IsEqualTo(1);
            await Assert.That(first.Board.Assets[0].W).IsEqualTo(2);
            await Assert.That(first.Board.Assets[0].H).IsEqualTo(3);
            await Assert.That(Convert.FromBase64String(first.Board.Assets[0].PngBase64)).IsEquivalentTo(TinyPng());
            await Assert.That(second.Board!.Path).IsNull(); // the startup file is handed out once
            await Assert.That((await h.Recent.ListAsync()).Count).IsEqualTo(1);
        }
    }

    [Test]
    public async Task SaveBoard_Untitled_AsksWhereToSaveAddsTheExtensionAndWrites()
    {
        var (h, id) = await StartUntitled();
        h.Shell.SaveAnswers.Enqueue(PathIn("picked")); // no extension typed

        var r = await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 1, Json), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(r.Status).IsEqualTo("ok");
            await Assert.That(r.Path).IsEqualTo(PathIn("picked.board"));
            await Assert.That(File.Exists(PathIn("picked.board"))).IsTrue();
            await Assert.That(h.Shell.SuggestedNames.Single()).IsEqualTo("Untitled");
        }
    }

    [Test]
    public async Task SaveBoard_CanceledDialog_ReturnsCanceledAndWritesNothing()
    {
        var (h, id) = await StartUntitled();
        h.Shell.SaveAnswers.Enqueue(null);

        var r = await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 1, Json), BoardHarness.Context, default);

        await Assert.That(r.Status).IsEqualTo("canceled");
        await Assert.That(Directory.GetFiles(Root, "*.board").Length).IsEqualTo(0);
    }

    [Test]
    public async Task SaveBoard_AfterTheFirstSave_WritesToTheSamePathWithoutAskingAgain()
    {
        var (h, id) = await StartUntitled();
        h.Shell.SaveAnswers.Enqueue(PathIn("one.board"));
        await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 1, Json), BoardHarness.Context, default);

        var again = await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 2, """{"schemaVersion":1,"v":2}"""), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(again.Path).IsEqualTo(PathIn("one.board"));
            await Assert.That(h.Shell.SaveDialogs).IsEqualTo(1);
            await Assert.That((await h.Store.OpenAsync(PathIn("one.board"))).Json).Contains("\"v\":2");
        }
    }

    [Test]
    public async Task SaveBoardAs_UsesTheSuggestedNameAndSwitchesThePath()
    {
        var (h, id) = await StartUntitled();
        h.Shell.SaveAnswers.Enqueue(PathIn("a.board"));
        await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 1, Json), BoardHarness.Context, default);
        h.Shell.SaveAnswers.Enqueue(PathIn("b.board"));

        var r = await h.Service.SaveBoardAsAsync(new SaveBoardAsRequest(id, 2, Json, "My: board?"), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(r.Path).IsEqualTo(PathIn("b.board"));
            await Assert.That(h.Shell.SuggestedNames.Last()).IsEqualTo("My board");
            var list = await h.Recent.ListAsync();
            await Assert.That(list[0].Name).IsEqualTo("b");
        }
    }

    [Test]
    public async Task SaveThenOpen_RoundTripsTheBoard()
    {
        var (h, id) = await StartUntitled();
        h.Shell.SaveAnswers.Enqueue(PathIn("round.board"));
        const string content = """{"schemaVersion":1,"items":[{"id":"x"}],"note":"héllo"}""";
        await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 1, content), BoardHarness.Context, default);

        var other = new BoardHarness(Root);
        var opened = await other.Service.OpenBoardAsync(new OpenBoardRequest(PathIn("round.board")), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(opened.Status).IsEqualTo("ok");
            await Assert.That(JsonElement.Parse(opened.Board!.BoardJson).GetProperty("note").GetString()).IsEqualTo("héllo");
            await Assert.That(opened.Board.ReadOnlyUntilEdit).IsTrue();
        }
    }

    [Test]
    public async Task OpenBoard_NullPath_ShowsTheDialog_AndCancelReturnsCanceled()
    {
        var h = new BoardHarness(Root);
        h.Shell.OpenAnswers.Enqueue(null);
        var r = await h.Service.OpenBoardAsync(new OpenBoardRequest(null), BoardHarness.Context, default);
        await Assert.That(r.Status).IsEqualTo("canceled");
        await Assert.That(h.Shell.OpenDialogs).IsEqualTo(1);
    }

    [Test]
    public async Task OpenBoard_MissingTooNewAndCorruptFiles_ReturnErrorCodes()
    {
        var h = new BoardHarness(Root);
        var missing = await h.Service.OpenBoardAsync(new OpenBoardRequest(PathIn("nope.board")), BoardHarness.Context, default);

        var seed = h.Store.CreateSession();
        // schemaVersion 5 cannot be saved by the store, so write the archive directly.
        await using (var fs = File.Create(PathIn("new.board")))
        {
            await BoardArchive.WriteAsync(fs, """{"schemaVersion":5}""", []);
        }

        await File.WriteAllTextAsync(PathIn("bad.board"), "not a zip");
        var tooNew = await h.Service.OpenBoardAsync(new OpenBoardRequest(PathIn("new.board")), BoardHarness.Context, default);
        var corrupt = await h.Service.OpenBoardAsync(new OpenBoardRequest(PathIn("bad.board")), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(missing.Error!.Code).IsEqualTo("board:not_found");
            await Assert.That(tooNew.Error!.Code).IsEqualTo("board:too_new");
            await Assert.That(corrupt.Error!.Code).IsEqualTo("board:corrupt");
            await Assert.That(missing.Status).IsEqualTo("error");
            await Assert.That(seed).IsNotNull();
        }
    }

    [Test]
    public async Task Autosave_Untitled_WritesRecoveryFilesAndReportsTheTarget()
    {
        var (h, id) = await StartUntitled();

        var r = await h.Service.AutosaveAsync(new AutosaveRequest(id, 3, Json), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(r.Status).IsEqualTo("ok");
            await Assert.That(r.Target).IsEqualTo("recovery");
            await Assert.That(File.Exists(Path.Combine(h.Paths.Recovery, id + ".board"))).IsTrue();
            var meta = JsonElement.Parse(await File.ReadAllTextAsync(Path.Combine(h.Paths.Recovery, id + ".meta.json")));
            await Assert.That(meta.GetProperty("displayName").GetString()).IsEqualTo("Untitled");
            await Assert.That(meta.TryGetProperty("savedUtc", out _)).IsTrue();
        }
    }

    [Test]
    public async Task ListRecovered_AfterAnUntitledAutosave_OffersTheCopy_AndRestoreOpensItInAFreshSession()
    {
        var (h, id) = await StartUntitled();
        await h.Service.AutosaveAsync(new AutosaveRequest(id, 2, """{"schemaVersion":1,"marker":"kept","assets":[],"items":[]}"""), BoardHarness.Context, default);

        // A new process: a fresh harness over the same folder sees what the crashed one left.
        var next = new BoardHarness(Root);
        var listed = await next.Service.ListRecoveredAsync(new ListRecoveredRequest(), default);
        await Assert.That(listed.Items.Count).IsEqualTo(1);
        await Assert.That(listed.Items[0].BoardId).IsEqualTo(id);

        var restored = await next.Service.RestoreRecoveredAsync(new RestoreRecoveredRequest(id), default);
        using (Assert.Multiple())
        {
            await Assert.That(restored.Status).IsEqualTo("ok");
            await Assert.That(restored.Board!.BoardJson).Contains("\"marker\":\"kept\"");
            await Assert.That(restored.Board.Path).IsNull();
            await Assert.That(restored.Board.ReadOnlyUntilEdit).IsFalse();
            await Assert.That(restored.Board.BoardId).IsNotEqualTo(id);
            await Assert.That((await next.Service.ListRecoveredAsync(new ListRecoveredRequest(), default)).Items.Count).IsEqualTo(1);
        }
    }

    [Test]
    public async Task DiscardRecovered_BoardFileLocked_CopyCanBeRetried()
    {
        var (h, id) = await StartUntitled();
        await h.Service.AutosaveAsync(new AutosaveRequest(id, 1, Json), BoardHarness.Context, default);
        using (File.OpenRead(Path.Combine(h.Paths.Recovery, id + ".board")))
        {
            var blocked = await h.Service.DiscardRecoveredAsync(new DiscardRecoveredRequest(id), default);
            await Assert.That(blocked.Ok).IsFalse();
            await Assert.That((await h.Service.ListRecoveredAsync(new ListRecoveredRequest(), default)).Items.Count).IsEqualTo(1);
        }
        var retry = await h.Service.DiscardRecoveredAsync(new DiscardRecoveredRequest(id), default);
        await Assert.That(retry.Ok).IsTrue();
    }

    [Test]
    public async Task DiscardRecovered_RemovesTheCopy_AndRestoringAMissingOneIsAnError()
    {
        var (h, id) = await StartUntitled();
        await h.Service.AutosaveAsync(new AutosaveRequest(id, 1, Json), BoardHarness.Context, default);

        await h.Service.DiscardRecoveredAsync(new DiscardRecoveredRequest(id), default);
        var gone = await h.Service.RestoreRecoveredAsync(new RestoreRecoveredRequest(id), default);
        using (Assert.Multiple())
        {
            await Assert.That((await h.Service.ListRecoveredAsync(new ListRecoveredRequest(), default)).Items.Count).IsEqualTo(0);
            await Assert.That(gone.Status).IsEqualTo("error");
        }
    }

    [Test]
    public async Task Autosave_WithAPath_WritesTheFileAndRemovesRecoveryFiles()
    {
        var (h, id) = await StartUntitled();
        await h.Service.AutosaveAsync(new AutosaveRequest(id, 1, Json), BoardHarness.Context, default); // recovery first
        h.Shell.SaveAnswers.Enqueue(PathIn("real.board"));
        await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 2, Json), BoardHarness.Context, default);

        var r = await h.Service.AutosaveAsync(new AutosaveRequest(id, 5, """{"schemaVersion":1,"v":5}"""), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(r.Target).IsEqualTo("file");
            await Assert.That((await h.Store.OpenAsync(PathIn("real.board"))).Json).Contains("\"v\":5");
            await Assert.That(Directory.GetFiles(h.Paths.Recovery).Length).IsEqualTo(0);
        }
    }

    [Test]
    public async Task Autosave_StaleRevision_IsIgnoredButReportsOk()
    {
        var (h, id) = await StartUntitled();
        h.Shell.SaveAnswers.Enqueue(PathIn("s.board"));
        await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 1, Json), BoardHarness.Context, default);
        await h.Service.AutosaveAsync(new AutosaveRequest(id, 7, """{"schemaVersion":1,"v":7}"""), BoardHarness.Context, default);

        var stale = await h.Service.AutosaveAsync(new AutosaveRequest(id, 4, """{"schemaVersion":1,"v":4}"""), BoardHarness.Context, default);
        var same = await h.Service.AutosaveAsync(new AutosaveRequest(id, 7, """{"schemaVersion":1,"v":99}"""), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(stale.Status).IsEqualTo("ok");
            await Assert.That(same.Status).IsEqualTo("ok");
            await Assert.That((await h.Store.OpenAsync(PathIn("s.board"))).Json).Contains("\"v\":7");
        }
    }

    [Test]
    public async Task Autosave_OfAnOpenedFile_WritesBackToThatFile()
    {
        var seed = new BoardHarness(Root);
        var sid = seed.Store.CreateSession();
        var file = PathIn("orig.board");
        await seed.Store.SaveAsync(sid, file, """{"schemaVersion":1,"v":1}""");

        var h = new BoardHarness(Root, file);
        var start = await h.Service.GetStartupBoardAsync(new GetStartupBoardRequest(), BoardHarness.Context, default);
        await h.Service.AutosaveAsync(new AutosaveRequest(start.Board!.BoardId, 1, """{"schemaVersion":1,"v":2}"""), BoardHarness.Context, default);

        await Assert.That((await h.Store.OpenAsync(file)).Json).Contains("\"v\":2");
    }

    [Test]
    public async Task Methods_UnknownBoardId_ReturnNotFound()
    {
        var (h, _) = await StartUntitled();
        var save = await h.Service.SaveBoardAsync(new SaveBoardRequest("someone-elses-id", 1, Json), BoardHarness.Context, default);
        var auto = await h.Service.AutosaveAsync(new AutosaveRequest("someone-elses-id", 1, Json), BoardHarness.Context, default);
        using (Assert.Multiple())
        {
            await Assert.That(save.Error!.Code).IsEqualTo("board:not_found");
            await Assert.That(auto.Error!.Code).IsEqualTo("board:not_found");
        }
    }

    [Test]
    public async Task Autosave_AndSave_RefuseTooNewOrInvalidJsonWithoutDamagingTheFile()
    {
        var (h, id) = await StartUntitled();
        h.Shell.SaveAnswers.Enqueue(PathIn("keep.board"));
        await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 1, """{"schemaVersion":1,"v":1}"""), BoardHarness.Context, default);

        var tooNew = await h.Service.AutosaveAsync(new AutosaveRequest(id, 2, """{"schemaVersion":9}"""), BoardHarness.Context, default);
        var bad = await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 3, "{"), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(tooNew.Error!.Code).IsEqualTo("board:too_new");
            await Assert.That(bad.Error!.Code).IsEqualTo("board:corrupt");
            await Assert.That((await h.Store.OpenAsync(PathIn("keep.board"))).Json).Contains("\"v\":1");
        }
    }

    [Test]
    public async Task ReportState_SetsTheTitleWithADotWhenDirty()
    {
        var h = new BoardHarness(Root);
        await h.Service.ReportStateAsync(new ReportStateRequest("id", true, "Plan"), BoardHarness.Context);
        await h.Service.ReportStateAsync(new ReportStateRequest("id", false, "Plan"), BoardHarness.Context);
        await h.Service.ReportStateAsync(new ReportStateRequest("id", false, "  "), BoardHarness.Context);

        await Assert.That(h.Shell.Titles).IsEquivalentTo(new[] { "• Plan — VisualThinker", "Plan — VisualThinker", "Untitled — VisualThinker" });
    }

    [Test]
    public async Task ListRecent_ReturnsOpenedFilesMostRecentFirst()
    {
        var (h, id) = await StartUntitled();
        h.Shell.SaveAnswers.Enqueue(PathIn("first.board"));
        await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 1, Json), BoardHarness.Context, default);
        h.Shell.SaveAnswers.Enqueue(PathIn("second.board"));
        await h.Service.SaveBoardAsAsync(new SaveBoardAsRequest(id, 2, Json, "x"), BoardHarness.Context, default);

        var list = await h.Service.ListRecentAsync(new ListRecentRequest(), default);

        using (Assert.Multiple())
        {
            await Assert.That(list.Items.Select(i => i.Name)).IsEquivalentTo(new[] { "second", "first" });
            await Assert.That(list.Items[0].Exists).IsTrue();
            await Assert.That(DateTimeOffset.TryParse(list.Items[0].LastOpenedUtc, out _)).IsTrue();
        }
    }

    [Test]
    public async Task Dispose_DiscardsTheSessionFolder()
    {
        var (h, id) = await StartUntitled();
        await Assert.That(Directory.Exists(h.Paths.SessionFolder(id))).IsTrue();
        h.Service.Dispose();
        await Assert.That(Directory.Exists(h.Paths.SessionFolder(id))).IsFalse();
    }

    [Test]
    public async Task OpeningAnotherBoard_ReplacesThePreviousSession()
    {
        var (h, firstId) = await StartUntitled();
        h.Shell.SaveAnswers.Enqueue(PathIn("o.board"));
        await h.Service.SaveBoardAsync(new SaveBoardRequest(firstId, 1, Json), BoardHarness.Context, default);

        var opened = await h.Service.OpenBoardAsync(new OpenBoardRequest(PathIn("o.board")), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(Directory.Exists(h.Paths.SessionFolder(firstId))).IsFalse();
            await Assert.That(Directory.Exists(h.Paths.SessionFolder(opened.Board!.BoardId))).IsTrue();
        }
    }

    [Test]
    public async Task ImportImage_ValidImage_StoresAReEncodedPngInTheSession()
    {
        var (h, id) = await StartUntitled();

        var r = await h.Service.ImportImageAsync(new ImportImageRequest(id, Convert.ToBase64String(RealPng()), "image/png"), default);

        using (Assert.Multiple())
        {
            await Assert.That(r.Status).IsEqualTo("ok");
            await Assert.That(r.Asset!.W).IsEqualTo(2);
            await Assert.That(r.Asset.H).IsEqualTo(3);
            await Assert.That(BoardJsonHeader.AssetIdPattern.IsMatch(r.Asset.Id)).IsTrue();
            await Assert.That(File.Exists(Path.Combine(h.Paths.SessionAssets(id), r.Asset.Id + ".png"))).IsTrue();
            await Assert.That(PngSignatureOk(Convert.FromBase64String(r.Asset.PngBase64))).IsTrue();
        }
    }

    [Test]
    public async Task ImportImage_ThenSaveAndOpen_TheImageComesBack()
    {
        var (h, id) = await StartUntitled();
        var r = await h.Service.ImportImageAsync(new ImportImageRequest(id, Convert.ToBase64String(RealPng()), "image/png"), default);
        var json = $$"""{"schemaVersion":1,"assets":[{"id":"{{r.Asset!.Id}}"}],"items":[]}""";
        h.Shell.SaveAnswers.Enqueue(PathIn("img.board"));
        await h.Service.SaveBoardAsync(new SaveBoardRequest(id, 1, json), BoardHarness.Context, default);

        var reopened = await h.Service.OpenBoardAsync(new OpenBoardRequest(PathIn("img.board")), BoardHarness.Context, default);

        using (Assert.Multiple())
        {
            await Assert.That(reopened.Board!.Assets.Count).IsEqualTo(1);
            await Assert.That(reopened.Board.Assets[0].Id).IsEqualTo(r.Asset.Id);
            await Assert.That(reopened.Board.Assets[0].W).IsEqualTo(2);
        }
    }

    [Test]
    public async Task ImportImage_NotAnImage_IsRefused()
    {
        var (h, id) = await StartUntitled();

        var r = await h.Service.ImportImageAsync(new ImportImageRequest(id, Convert.ToBase64String("not an image"u8.ToArray()), "image/png"), default);

        using (Assert.Multiple())
        {
            await Assert.That(r.Status).IsEqualTo("error");
            await Assert.That(r.Error!.Code).IsEqualTo("image:invalid");
            await Assert.That(r.Asset).IsNull();
            await Assert.That(Directory.GetFiles(h.Paths.SessionAssets(id)).Length).IsEqualTo(0);
        }
    }

    [Test]
    public async Task ImportImage_BadBase64_IsRefused()
    {
        var (h, id) = await StartUntitled();

        var r = await h.Service.ImportImageAsync(new ImportImageRequest(id, "***not base64***", "image/png"), default);

        await Assert.That(r.Error!.Code).IsEqualTo("image:invalid");
    }

    [Test]
    public async Task ImportImage_ForAnotherBoard_IsRefused()
    {
        var (h, _) = await StartUntitled();

        var r = await h.Service.ImportImageAsync(new ImportImageRequest(BoardFileStore.NewBoardId(), Convert.ToBase64String(RealPng()), "image/png"), default);

        await Assert.That(r.Status).IsEqualTo("error");
    }

    /// <summary>A real 2 x 3 PNG (the hand-made TinyPng above has a header only some readers accept).</summary>
    private static byte[] RealPng()
    {
        using var bitmap = new SkiaSharp.SKBitmap(2, 3);
        bitmap.Erase(SkiaSharp.SKColors.SeaGreen);
        using var image = SkiaSharp.SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SkiaSharp.SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }

    private static bool PngSignatureOk(byte[] bytes) => bytes.Length > 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47;
}
