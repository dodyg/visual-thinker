using System.Text.Json;

namespace VisualThinker.Core.Agent;

/// <summary>One drawing command from an agent: a tool name and its arguments as a JSON object (<c>{}</c> when none).</summary>
public sealed record AgentRequest(string Tool, string ArgsJson);

/// <summary>
/// The answer to an <see cref="AgentRequest"/>. <c>Json</c> is the tool's result (a JSON document), <c>PngBase64</c> is
/// set only by tools that return a picture, <c>Error</c> is a message an agent can act on when <c>Ok</c> is false.
/// </summary>
public sealed record AgentResponse(bool Ok, string? Json, string? PngBase64, string? Error)
{
    public static AgentResponse Success(string json, string? pngBase64 = null) => new(true, json, pngBase64, null);

    public static AgentResponse Failure(string error) => new(false, null, null, error);
}

/// <summary>Runs agent commands against the open board.</summary>
public interface IAgentExecutor
{
    Task<AgentResponse> ExecuteAsync(AgentRequest request, CancellationToken cancellationToken);
}

/// <summary>The wire format between the MCP server process and the running app: one JSON document per line, each way.</summary>
public static class AgentProtocol
{
    /// <summary>Longest line either side accepts (a rendered picture is the biggest message).</summary>
    public const int MaxLineChars = 64 * 1024 * 1024;

    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);

    public static T? Deserialize<T>(string json) => JsonSerializer.Deserialize<T>(json, Options);

    /// <summary>
    /// The pipe name: one per Windows user, so two signed-in users each reach their own app. The pipe is also created
    /// with a current-user-only access rule, so nobody else can connect to it.
    /// </summary>
    public static string PipeName(string? userName = null)
    {
        var user = userName ?? Environment.UserName;
        var safe = new string([.. user.Select(c => char.IsAsciiLetterOrDigit(c) ? c : '_')]);
        return $"visualthinker-agent-{safe}";
    }
}
