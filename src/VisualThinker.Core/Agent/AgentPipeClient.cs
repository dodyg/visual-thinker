using System.IO.Pipes;
using System.Text;

namespace VisualThinker.Core.Agent;

/// <summary>Sends one command to the running app over its pipe and returns the answer.</summary>
public static class AgentPipeClient
{
    public static async Task<AgentResponse> CallAsync(AgentRequest request, string? pipeName, TimeSpan connectTimeout, CancellationToken cancellationToken)
    {
        await using var client = new NamedPipeClientStream(".", pipeName ?? AgentProtocol.PipeName(), PipeDirection.InOut, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
        try
        {
            await client.ConnectAsync(connectTimeout, cancellationToken).ConfigureAwait(false);
        }
        catch (TimeoutException)
        {
            return AgentResponse.Failure($"{ProductInfo.Name} is not running. Start the app, then try again.");
        }

        var utf8 = new UTF8Encoding(false);
        using var reader = new StreamReader(client, utf8, false, 1024 * 16, leaveOpen: true);
        await using var writer = new StreamWriter(client, utf8, 1024 * 16, leaveOpen: true) { AutoFlush = true };
        await writer.WriteLineAsync(AgentProtocol.Serialize(request).AsMemory(), cancellationToken).ConfigureAwait(false);
        var line = await reader.ReadLineAsync(cancellationToken).ConfigureAwait(false);
        return line is null
            ? AgentResponse.Failure($"{ProductInfo.Name} closed the connection.")
            : AgentProtocol.Deserialize<AgentResponse>(line) ?? AgentResponse.Failure("The answer could not be read.");
    }
}
