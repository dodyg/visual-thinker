using VisualThinker.Core.Agent;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Rendering;
using VisualThinker.Desktop.Composition;
using VisualThinker.Desktop.Rpc;
using VisualThinker.Desktop.Rpc.Dtos;

namespace VisualThinker.Desktop.Tests;

public class AgentBrokerTests : TempFolderTests
{
    private AgentBroker NewBroker(TimeSpan? timeout = null) =>
        new(new PngRenderer(new FontRegistry(Path.Combine(Root, "no-fonts"))), NullLog.Instance, timeout);

    /// <summary>Wires the broker to a fake page that answers every command with <paramref name="answer"/>.</summary>
    private static AgentService Connect(AgentBroker broker, Func<AgentCommandEvent, (bool Ok, string? Json, string? Error)> answer, List<AgentCommandEvent>? seen = null)
    {
        var service = new AgentService(broker);
        broker.UsePublisher(e =>
        {
            seen?.Add(e);
            var (ok, json, error) = answer(e);
            return Task.Run(() => service.RespondAsync(new AgentRespondRequest(e.Id, ok, json, error)).AsTask());
        });
        return service;
    }

    [Test]
    public async Task ExecuteAsync_PageNotReady_AsksToWait()
    {
        var broker = NewBroker();
        Connect(broker, _ => (true, "{}", null));

        var response = await broker.ExecuteAsync(new AgentRequest("get_board", "{}"), CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(response.Ok).IsFalse();
            await Assert.That(response.Error).Contains("not ready");
        }
    }

    [Test]
    public async Task ExecuteAsync_AccessTurnedOff_RefusesWithoutAskingThePage()
    {
        var broker = NewBroker();
        var seen = new List<AgentCommandEvent>();
        var service = Connect(broker, _ => (true, "{}", null), seen);
        await service.ReadyAsync(new AgentReadyRequest());
        broker.Enabled = false;

        var off = await broker.ExecuteAsync(new AgentRequest("get_board", "{}"), CancellationToken.None);
        broker.Enabled = true;
        var on = await broker.ExecuteAsync(new AgentRequest("get_board", "{}"), CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(off.Ok).IsFalse();
            await Assert.That(off.Error).Contains("turned off");
            await Assert.That(on.Ok).IsTrue();
            await Assert.That(seen).HasSingleItem();
        }
    }

    [Test]
    public async Task SetSettings_AgentAccessOff_TurnsTheBrokerOffAndPersists()
    {
        var broker = NewBroker();
        using var store = new VisualThinker.Core.Settings.SettingsStore(PathIn("settings.json"));
        var service = new SettingsService(store, broker);

        var saved = await service.SetSettingsAsync(
            new SetSettingsRequest(new AppSettingsDto("system", "en", [], null, true, false, AgentAccess: false)),
            default);
        var reloaded = await store.LoadAsync();

        using (Assert.Multiple())
        {
            await Assert.That(broker.Enabled).IsFalse();
            await Assert.That(saved.Settings.AgentAccess).IsFalse();
            await Assert.That(reloaded.AgentAccess).IsFalse();
        }
    }

    [Test]
    public async Task ExecuteAsync_PageReady_ForwardsCommandAndReturnsResult()
    {
        var broker = NewBroker();
        var seen = new List<AgentCommandEvent>();
        var service = Connect(broker, _ => (true, """{"id":"a1"}""", null), seen);
        await service.ReadyAsync(new AgentReadyRequest());

        var response = await broker.ExecuteAsync(new AgentRequest("add_shape", """{"kind":"circle"}"""), CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(response.Ok).IsTrue();
            await Assert.That(response.Json).IsEqualTo("""{"id":"a1"}""");
            await Assert.That(seen).HasSingleItem();
            await Assert.That(seen[0].Tool).IsEqualTo("add_shape");
            await Assert.That(seen[0].ArgsJson).IsEqualTo("""{"kind":"circle"}""");
        }
    }

    [Test]
    public async Task ExecuteAsync_PageReportsError_PassesTheMessageThrough()
    {
        var broker = NewBroker();
        var service = Connect(broker, _ => (false, null, "No item with id \"x\"."));
        await service.ReadyAsync(new AgentReadyRequest());

        var response = await broker.ExecuteAsync(new AgentRequest("update_item", "{}"), CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(response.Ok).IsFalse();
            await Assert.That(response.Error).IsEqualTo("No item with id \"x\".");
        }
    }

    [Test]
    public async Task ExecuteAsync_PageNeverAnswers_TimesOut()
    {
        var broker = NewBroker(TimeSpan.FromMilliseconds(100));
        broker.UsePublisher(_ => Task.CompletedTask);
        broker.MarkReady();

        var response = await broker.ExecuteAsync(new AgentRequest("get_board", "{}"), CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(response.Ok).IsFalse();
            await Assert.That(response.Error).Contains("did not answer");
        }
    }

    [Test]
    public async Task Complete_UnknownId_IsIgnored()
    {
        var broker = NewBroker();

        broker.Complete("nope", true, "{}", null);

        await Assert.That(broker).IsNotNull();
    }

    [Test]
    public async Task ExecuteAsync_RenderBoard_ReturnsAPngFromThePagesSvg()
    {
        var broker = NewBroker();
        const string svg = """<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50"><rect width="100" height="50" fill="#ff0000"/></svg>""";
        var reply = System.Text.Json.JsonSerializer.Serialize(new { svg, width = 100, height = 50, background = "#ffffff" });
        var service = Connect(broker, _ => (true, reply, null));
        await service.ReadyAsync(new AgentReadyRequest());

        var response = await broker.ExecuteAsync(new AgentRequest(AgentBroker.RenderTool, "{}"), CancellationToken.None);

        var png = response.PngBase64 is null ? [] : Convert.FromBase64String(response.PngBase64);
        using (Assert.Multiple())
        {
            await Assert.That(response.Ok).IsTrue();
            await Assert.That(png.Take(4).ToArray()).IsEquivalentTo(new byte[] { 0x89, 0x50, 0x4E, 0x47 });
        }
    }

    [Test]
    public async Task ExecuteAsync_RenderBoardOfAnEmptyBoard_Explains()
    {
        var broker = NewBroker();
        var service = Connect(broker, _ => (true, """{"empty":true}""", null));
        await service.ReadyAsync(new AgentReadyRequest());

        var response = await broker.ExecuteAsync(new AgentRequest(AgentBroker.RenderTool, "{}"), CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(response.Ok).IsFalse();
            await Assert.That(response.Error).Contains("empty");
        }
    }
}
