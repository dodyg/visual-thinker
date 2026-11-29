using NeoAstra.Rpc;
using VisualThinker.Desktop.Composition;

namespace VisualThinker.Desktop.Rpc;

public sealed record AgentReadyRequest;

public sealed record AgentReadyResponse;

/// <summary>The page's answer to a command: <c>Json</c> is the result when <c>Ok</c>, <c>Error</c> a message otherwise.</summary>
public sealed record AgentRespondRequest(string Id, bool Ok, string? Json, string? Error);

public sealed record AgentRespondResponse;

/// <summary>Push events for agent commands (declarations only).</summary>
public sealed class AgentEvents
{
    /// <summary>An agent (over MCP) asked the page to run a drawing command; the page answers with <c>agent.respond</c>.</summary>
    [NeoRpcEvent("agent.commandRequested")]
    public AgentCommandEvent CommandRequested => throw new NotSupportedException("Declaration only.");
}

/// <summary>The page's side of the agent bridge (see <see cref="AgentBroker"/>).</summary>
[NeoRpcService("agent", Version = 1)]
public sealed class AgentService(AgentBroker broker)
{
    /// <summary>The page is listening for commands.</summary>
    [NeoRpcMethod("ready")]
    public ValueTask<AgentReadyResponse> ReadyAsync(AgentReadyRequest request)
    {
        broker.MarkReady();
        return ValueTask.FromResult(new AgentReadyResponse());
    }

    [NeoRpcMethod("respond")]
    public ValueTask<AgentRespondResponse> RespondAsync(AgentRespondRequest request)
    {
        broker.Complete(request.Id, request.Ok, request.Json, request.Error);
        return ValueTask.FromResult(new AgentRespondResponse());
    }
}
