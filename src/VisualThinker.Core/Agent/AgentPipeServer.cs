using System.IO.Pipes;
using System.Text;
using System.Text.Json;
using VisualThinker.Core.Logging;

namespace VisualThinker.Core.Agent;

/// <summary>
/// Listens on a per-user named pipe (no network port) and hands each request line to the <see cref="IAgentExecutor"/>.
/// The MCP server process (<c>VisualThinker.Mcp</c>) is the client.
/// </summary>
public sealed class AgentPipeServer(IAgentExecutor executor, ILog log, string? pipeName = null) : IAsyncDisposable
{
    private readonly string name = pipeName ?? AgentProtocol.PipeName();
    private readonly CancellationTokenSource stop = new();
    private Task? accepting;

    public string PipeName => name;

    public void Start() => accepting ??= Task.Run(() => AcceptLoopAsync(stop.Token));

    private async Task AcceptLoopAsync(CancellationToken cancellationToken)
    {
        while (!cancellationToken.IsCancellationRequested)
        {
            NamedPipeServerStream server;
            try
            {
                server = new NamedPipeServerStream(
                    name,
                    PipeDirection.InOut,
                    NamedPipeServerStream.MaxAllowedServerInstances,
                    PipeTransmissionMode.Byte,
                    PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
            }
            catch (IOException ex)
            {
                // Another process owns the name (a second copy of the app); agents will reach that one.
                log.Write(LogLevel.Warning, $"Agent pipe unavailable: {ex.Message}");
                return;
            }

            try
            {
                await server.WaitForConnectionAsync(cancellationToken).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                await server.DisposeAsync().ConfigureAwait(false);
                return;
            }
            catch (IOException)
            {
                await server.DisposeAsync().ConfigureAwait(false);
                continue;
            }

            _ = Task.Run(() => ServeAsync(server, cancellationToken), cancellationToken);
        }
    }

    private async Task ServeAsync(NamedPipeServerStream server, CancellationToken cancellationToken)
    {
        await using (server.ConfigureAwait(false))
        {
            var utf8 = new UTF8Encoding(false);
            using var reader = new StreamReader(server, utf8, false, 1024 * 16, leaveOpen: true);
            await using var writer = new StreamWriter(server, utf8, 1024 * 16, leaveOpen: true) { AutoFlush = true };
            try
            {
                while (await reader.ReadLineAsync(cancellationToken).ConfigureAwait(false) is { } line)
                {
                    var response = await HandleAsync(line, cancellationToken).ConfigureAwait(false);
                    await writer.WriteLineAsync(AgentProtocol.Serialize(response).AsMemory(), cancellationToken).ConfigureAwait(false);
                }
            }
            catch (Exception ex) when (ex is IOException or OperationCanceledException or ObjectDisposedException)
            {
                // The client went away or the app is closing.
            }
        }
    }

    private async Task<AgentResponse> HandleAsync(string line, CancellationToken cancellationToken)
    {
        if (line.Length > AgentProtocol.MaxLineChars)
        {
            return AgentResponse.Failure("The request is too large.");
        }

        AgentRequest? request;
        try
        {
            request = AgentProtocol.Deserialize<AgentRequest>(line);
        }
        catch (JsonException)
        {
            request = null;
        }

        if (request is null || string.IsNullOrWhiteSpace(request.Tool))
        {
            return AgentResponse.Failure("The request is not valid.");
        }

        try
        {
            var args = string.IsNullOrWhiteSpace(request.ArgsJson) ? "{}" : request.ArgsJson;
            return await executor.ExecuteAsync(request with { ArgsJson = args }, cancellationToken).ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception ex)
        {
            log.Write(LogLevel.Error, $"Agent command {request.Tool} failed: {ex}");
            return AgentResponse.Failure("The command failed inside the app.");
        }
    }

    public async ValueTask DisposeAsync()
    {
        await stop.CancelAsync().ConfigureAwait(false);
        if (accepting is not null)
        {
            try
            {
                await accepting.WaitAsync(TimeSpan.FromSeconds(2)).ConfigureAwait(false);
            }
            catch (Exception ex) when (ex is TimeoutException or OperationCanceledException)
            {
            }
        }

        stop.Dispose();
    }
}
