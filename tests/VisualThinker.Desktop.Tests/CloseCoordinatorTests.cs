using NeoAstra;
using VisualThinker.Desktop.Composition;
using VisualThinker.Desktop.Rpc.Dtos;

namespace VisualThinker.Desktop.Tests;

public class CloseCoordinatorTests : TempFolderTests
{
    private const string Json = """{"schemaVersion":1,"assets":[],"items":[]}""";

    [Test]
    [Arguments(NeoWindowCloseReason.User, true, true, false, false, CloseAction.CloseClean)]
    [Arguments(NeoWindowCloseReason.User, true, true, true, false, CloseAction.FlushThenClose)]
    [Arguments(NeoWindowCloseReason.User, true, false, false, false, CloseAction.CloseClean)]
    [Arguments(NeoWindowCloseReason.User, true, false, true, false, CloseAction.Ask)]
    [Arguments(NeoWindowCloseReason.ApplicationQuit, true, false, false, true, CloseAction.Ask)]
    [Arguments(NeoWindowCloseReason.SessionEnd, false, false, true, true, CloseAction.Leave)]
    [Arguments(NeoWindowCloseReason.System, false, true, true, false, CloseAction.Leave)]
    [Arguments(NeoWindowCloseReason.Automated, true, false, true, true, CloseAction.Ask)]
    public async Task Decide_FollowsTheCloseTable(NeoWindowCloseReason reason, bool canCancel, bool titled, bool dirty, bool recovered, CloseAction expected)
    {
        await Assert.That(CloseCoordinator.Decide(reason, canCancel, titled, dirty, recovered)).IsEqualTo(expected);
    }

    private async Task<(BoardHarness H, string Id)> Untitled(bool withRecovery)
    {
        var h = new BoardHarness(Root);
        var start = await h.Service.GetStartupBoardAsync(new GetStartupBoardRequest(), BoardHarness.Context, default);
        var id = start.Board!.BoardId;
        if (withRecovery)
        {
            await h.Service.AutosaveAsync(new AutosaveRequest(id, 1, Json), BoardHarness.Context, default);
        }

        return (h, id);
    }

    private static (List<string> Calls, Func<string, string, Task> Publish) Recorder(CloseCoordinator close, bool answer, bool respond = true)
    {
        var calls = new List<string>();
        return (calls, (id, action) =>
        {
            calls.Add(action);
            if (respond)
            {
                close.CompleteFlush(answer);
            }

            return Task.CompletedTask;
        });
    }

    [Test]
    public async Task CleanUntitledBoard_ClosesWithoutAskingAndDeletesNothingElse()
    {
        var (h, _) = await Untitled(withRecovery: false);
        var canceled = false;
        await h.Close.HandleAsync(NeoWindowCloseReason.User, true, () => canceled = true, default);
        await Assert.That(canceled).IsFalse();
    }

    [Test]
    public async Task UntitledWithWork_DontSave_DeletesTheRecoveryCopyAndCloses()
    {
        var (h, id) = await Untitled(withRecovery: true);
        h.Shell.NextChoice = SaveChoice.DontSave;
        var canceled = false;
        await h.Close.HandleAsync(NeoWindowCloseReason.User, true, () => canceled = true, default);
        using (Assert.Multiple())
        {
            await Assert.That(canceled).IsFalse();
            await Assert.That(File.Exists(h.Recovery.BoardFile(id))).IsFalse();
        }
    }

    [Test]
    public async Task UntitledWithWork_Cancel_KeepsTheWindowAndTheCopy()
    {
        var (h, id) = await Untitled(withRecovery: true);
        h.Shell.NextChoice = SaveChoice.Cancel;
        var canceled = false;
        await h.Close.HandleAsync(NeoWindowCloseReason.User, true, () => canceled = true, default);
        using (Assert.Multiple())
        {
            await Assert.That(canceled).IsTrue();
            await Assert.That(File.Exists(h.Recovery.BoardFile(id))).IsTrue();
        }
    }

    [Test]
    public async Task UntitledWithWork_Save_AsksThePageToSave_ThenClosesAndDeletesTheCopy()
    {
        var (h, id) = await Untitled(withRecovery: true);
        h.Shell.NextChoice = SaveChoice.Save;
        var (calls, publish) = Recorder(h.Close, answer: true);
        h.Close.UsePublisher(publish);
        var canceled = false;
        await h.Close.HandleAsync(NeoWindowCloseReason.User, true, () => canceled = true, default);
        using (Assert.Multiple())
        {
            await Assert.That(calls.SequenceEqual(["save"])).IsTrue();
            await Assert.That(canceled).IsFalse();
            await Assert.That(File.Exists(h.Recovery.BoardFile(id))).IsFalse();
        }
    }

    [Test]
    public async Task UntitledWithWork_SaveDialogCanceled_StaysOpen()
    {
        var (h, id) = await Untitled(withRecovery: true);
        h.Shell.NextChoice = SaveChoice.Save;
        var (_, publish) = Recorder(h.Close, answer: false);
        h.Close.UsePublisher(publish);
        var canceled = false;
        await h.Close.HandleAsync(NeoWindowCloseReason.User, true, () => canceled = true, default);
        using (Assert.Multiple())
        {
            await Assert.That(canceled).IsTrue();
            await Assert.That(File.Exists(h.Recovery.BoardFile(id))).IsTrue();
        }
    }

    [Test]
    [Arguments(true)]
    [Arguments(false)]
    public async Task HandleAsync_DirtyTitledBoard_ClosesOnlyAfterSuccessfulFlush(bool saved)
    {
        var h = new BoardHarness(Root);
        var file = PathIn("t.board");
        var seed = h.Store.CreateSession();
        await h.Store.SaveAsync(seed, file, Json);
        await h.Service.OpenBoardAsync(new OpenBoardRequest(file), BoardHarness.Context, default);
        h.WindowState.PageDirty = true;
        var (calls, publish) = Recorder(h.Close, answer: saved);
        h.Close.UsePublisher(publish);
        var canceled = false;
        await h.Close.HandleAsync(NeoWindowCloseReason.User, true, () => canceled = true, default);
        using (Assert.Multiple())
        {
            await Assert.That(calls.SequenceEqual(["flush"])).IsTrue();
            await Assert.That(canceled).IsEqualTo(!saved);
        }
    }

    [Test]
    public async Task APageThatDoesNotAnswer_DoesNotBlockTheClose()
    {
        var h = new BoardHarness(Root);
        var file = PathIn("t.board");
        var seed = h.Store.CreateSession();
        await h.Store.SaveAsync(seed, file, Json);
        await h.Service.OpenBoardAsync(new OpenBoardRequest(file), BoardHarness.Context, default);
        h.WindowState.PageDirty = true;
        var (_, publish) = Recorder(h.Close, answer: true, respond: false);
        h.Close.UsePublisher(publish);
        using var deadline = new CancellationTokenSource(TimeSpan.FromMilliseconds(200)); // stands in for the 3 s timeout
        var canceled = false;
        await h.Close.HandleAsync(NeoWindowCloseReason.User, true, () => canceled = true, deadline.Token);
        await Assert.That(canceled).IsFalse();
    }

    [Test]
    public async Task SessionEnd_LeavesTheRecoveryCopyAlone()
    {
        var (h, id) = await Untitled(withRecovery: true);
        await h.Close.HandleAsync(NeoWindowCloseReason.SessionEnd, false, () => { }, default);
        await Assert.That(File.Exists(h.Recovery.BoardFile(id))).IsTrue();
    }

    [Test]
    public async Task FlushedFromAnOldBoard_IsIgnored()
    {
        var (h, _) = await Untitled(withRecovery: false);
        h.Close.UsePublisher((_, _) => Task.CompletedTask);
        await h.Service.FlushedAsync(new FlushedRequest("not-the-open-board", true));
        await Assert.That(h.WindowState.BoardId).IsNotNull(); // no pending request: completing nothing must not throw
    }
}
