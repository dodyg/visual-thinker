using System.Collections.Concurrent;
using System.Text.Json;
using VisualThinker.Core.Agent;
using VisualThinker.Core.Logging;
using VisualThinker.Core.Rendering;

namespace VisualThinker.Desktop.Composition;

/// <summary>A command on its way to the page: <c>Id</c> pairs it with the page's answer.</summary>
public sealed record AgentCommandEvent(string Id, string Tool, string ArgsJson);

/// <summary>
/// Carries agent commands to the page and its answers back. The board lives in the page (principle P-1), so the host
/// cannot edit it: it publishes <c>agent.commandRequested</c>, the page runs the command against its store and answers
/// with <c>agent.respond</c>. The one command the host finishes itself is <c>render_board</c>, whose picture comes from
/// the page's SVG rendered by <see cref="PngRenderer"/>.
/// </summary>
public sealed class AgentBroker(PngRenderer renderer, ILog log, TimeSpan? timeout = null) : IAgentExecutor
{
    public const string RenderTool = "render_board";
    private const int DefaultMaxSide = 1600;

    private readonly ConcurrentDictionary<string, TaskCompletionSource<PageReply>> pending = new();
    private readonly TimeSpan limit = timeout ?? TimeSpan.FromSeconds(30);
    private Func<AgentCommandEvent, Task>? publish;
    private volatile bool pageReady;
    private volatile bool enabled = true;

    /// <summary>False when the person turned agent access off (View menu): every command is refused.</summary>
    public bool Enabled { get => enabled; set => enabled = value; }

    /// <summary>Sets how a command reaches the page.</summary>
    public void UsePublisher(Func<AgentCommandEvent, Task> publisher) => publish = publisher;

    /// <summary>The page has subscribed and can run commands (it calls this once the board is loaded).</summary>
    public void MarkReady() => pageReady = true;

    /// <summary>The page's answer to a command. An unknown or already-answered id is ignored.</summary>
    public void Complete(string id, bool ok, string? json, string? error)
    {
        if (pending.TryRemove(id, out var waiter))
        {
            waiter.TrySetResult(new PageReply(ok, json, error));
        }
    }

    public async Task<AgentResponse> ExecuteAsync(AgentRequest request, CancellationToken cancellationToken)
    {
        if (!enabled)
        {
            return AgentResponse.Failure($"Agent access is turned off in {VisualThinker.Core.ProductInfo.Name} (View menu > Allow agents to draw). Ask the person to turn it on.");
        }

        if (publish is null || !pageReady)
        {
            return AgentResponse.Failure($"The {VisualThinker.Core.ProductInfo.Name} window is not ready. Wait a moment and try again.");
        }

        var id = Guid.NewGuid().ToString("N");
        var waiter = new TaskCompletionSource<PageReply>(TaskCreationOptions.RunContinuationsAsynchronously);
        pending[id] = waiter;
        try
        {
            await publish(new AgentCommandEvent(id, request.Tool, request.ArgsJson)).ConfigureAwait(false);
            var reply = await waiter.Task.WaitAsync(limit, cancellationToken).ConfigureAwait(false);
            if (!reply.Ok)
            {
                return AgentResponse.Failure(reply.Error ?? "The command failed.");
            }

            var json = reply.Json ?? "null";
            return request.Tool == RenderTool ? Render(json, request.ArgsJson) : AgentResponse.Success(json);
        }
        catch (TimeoutException)
        {
            return AgentResponse.Failure("The window did not answer in time. It may be busy or showing a dialog.");
        }
        finally
        {
            pending.TryRemove(id, out _);
        }
    }

    private AgentResponse Render(string pageJson, string argsJson)
    {
        try
        {
            using var page = JsonDocument.Parse(pageJson);
            var root = page.RootElement;
            if (root.TryGetProperty("empty", out var empty) && empty.ValueKind == JsonValueKind.True)
            {
                return AgentResponse.Failure("The board is empty, so there is nothing to render.");
            }

            var svg = root.GetProperty("svg").GetString() ?? throw new InvalidDataException("No svg.");
            var width = root.GetProperty("width").GetDouble();
            var height = root.GetProperty("height").GetDouble();
            var background = root.TryGetProperty("background", out var bg) ? bg.GetString() : null;

            var maxSide = DefaultMaxSide;
            using (var args = JsonDocument.Parse(argsJson))
            {
                if (args.RootElement.ValueKind == JsonValueKind.Object
                    && args.RootElement.TryGetProperty("maxSide", out var m)
                    && m.TryGetInt32(out var requested))
                {
                    maxSide = Math.Clamp(requested, 64, PngRenderer.MaxSide);
                }
            }

            var scale = (float)Math.Clamp(maxSide / Math.Max(width, height), 0.1, 2.0);
            var png = renderer.Render(svg, scale, background);
            return AgentResponse.Success("{\"ok\":true}", Convert.ToBase64String(png));
        }
        catch (ExportException ex)
        {
            return AgentResponse.Failure(ex.Message);
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidDataException or InvalidOperationException or FormatException)
        {
            log.Write(LogLevel.Warning, $"Agent render reply was not usable: {ex.Message}");
            return AgentResponse.Failure("The board could not be rendered.");
        }
    }

    private readonly record struct PageReply(bool Ok, string? Json, string? Error);
}
