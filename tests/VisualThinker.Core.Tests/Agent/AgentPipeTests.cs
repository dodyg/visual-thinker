using VisualThinker.Core.Agent;
using VisualThinker.Core.Logging;

namespace VisualThinker.Core.Tests.Agent;

public class AgentPipeTests
{
    private sealed class EchoExecutor : IAgentExecutor
    {
        public Task<AgentResponse> ExecuteAsync(AgentRequest request, CancellationToken cancellationToken) =>
            request.Tool switch
            {
                "boom" => throw new InvalidOperationException("secret detail"),
                "fail" => Task.FromResult(AgentResponse.Failure("nope")),
                _ => Task.FromResult(AgentResponse.Success($"{{\"tool\":\"{request.Tool}\",\"args\":{request.ArgsJson}}}", "AAEC")),
            };
    }

    private static string NewPipeName() => "vt-test-" + Guid.NewGuid().ToString("N");

    [Test]
    public async Task CallAsync_RoundTrip_ReturnsExecutorAnswer()
    {
        var name = NewPipeName();
        await using var server = new AgentPipeServer(new EchoExecutor(), NullLog.Instance, name);
        server.Start();

        var response = await AgentPipeClient.CallAsync(new AgentRequest("add_shape", """{"x":1}"""), name, TimeSpan.FromSeconds(5), CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(response.Ok).IsTrue();
            await Assert.That(response.Json).IsEqualTo("""{"tool":"add_shape","args":{"x":1}}""");
            await Assert.That(response.PngBase64).IsEqualTo("AAEC");
        }
    }

    [Test]
    public async Task CallAsync_ExecutorFailure_IsReportedAsFailure()
    {
        var name = NewPipeName();
        await using var server = new AgentPipeServer(new EchoExecutor(), NullLog.Instance, name);
        server.Start();

        var response = await AgentPipeClient.CallAsync(new AgentRequest("fail", "{}"), name, TimeSpan.FromSeconds(5), CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(response.Ok).IsFalse();
            await Assert.That(response.Error).IsEqualTo("nope");
        }
    }

    [Test]
    public async Task CallAsync_ExecutorThrows_HidesTheExceptionDetail()
    {
        var name = NewPipeName();
        var log = new RecordingLog();
        await using var server = new AgentPipeServer(new EchoExecutor(), log, name);
        server.Start();

        var response = await AgentPipeClient.CallAsync(new AgentRequest("boom", "{}"), name, TimeSpan.FromSeconds(5), CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(response.Ok).IsFalse();
            await Assert.That(response.Error).DoesNotContain("secret");
            await Assert.That(log.Entries.Any(e => e.Message.Contains("secret detail", StringComparison.Ordinal))).IsTrue();
        }
    }

    [Test]
    public async Task CallAsync_NoServer_SaysTheAppIsNotRunning()
    {
        var response = await AgentPipeClient.CallAsync(new AgentRequest("get_board", "{}"), NewPipeName(), TimeSpan.FromMilliseconds(200), CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(response.Ok).IsFalse();
            await Assert.That(response.Error).Contains("not running");
        }
    }

    [Test]
    public async Task CallAsync_SeveralClients_AreServedIndependently()
    {
        var name = NewPipeName();
        await using var server = new AgentPipeServer(new EchoExecutor(), NullLog.Instance, name);
        server.Start();

        var calls = Enumerable.Range(0, 5)
            .Select(i => AgentPipeClient.CallAsync(new AgentRequest($"t{i}", "{}"), name, TimeSpan.FromSeconds(5), CancellationToken.None));
        var responses = await Task.WhenAll(calls);

        await Assert.That(responses.Select(r => r.Json!.Contains("\"t", StringComparison.Ordinal)).All(x => x)).IsTrue();
        await Assert.That(responses.Select(r => r.Json).Distinct().Count()).IsEqualTo(5);
    }

    [Test]
    [Arguments("alice", "visualthinker-agent-alice")]
    [Arguments(@"DOMAIN\bob smith", "visualthinker-agent-DOMAIN_bob_smith")]
    public async Task PipeName_UserName_IsSanitized(string user, string expected)
    {
        await Assert.That(AgentProtocol.PipeName(user)).IsEqualTo(expected);
    }
}

internal sealed class RecordingLog : ILog
{
    public List<(LogLevel Level, string Message)> Entries { get; } = [];

    public void Write(LogLevel level, string message) => Entries.Add((level, message));
}
