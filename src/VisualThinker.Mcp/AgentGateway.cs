using VisualThinker.Core.Agent;

namespace VisualThinker.Mcp;

/// <summary>How a tool call reaches the running app. A fake stands in for the pipe in tests.</summary>
public interface IAgentGateway
{
    Task<AgentResponse> SendAsync(AgentRequest request, CancellationToken cancellationToken);
}

public sealed class PipeAgentGateway : IAgentGateway
{
    public Task<AgentResponse> SendAsync(AgentRequest request, CancellationToken cancellationToken) =>
        AgentPipeClient.CallAsync(request, pipeName: null, TimeSpan.FromSeconds(3), cancellationToken);
}
