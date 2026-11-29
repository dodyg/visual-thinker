#if DEBUG
using NeoAstra.Rpc;

namespace VisualThinker.Desktop.Rpc;

public sealed record GetDebugEditsRequest;

/// <summary>The edits an automated run wants the page to make on startup (<c>Shapes</c> labelled <c>Label 1..n</c>).</summary>
public sealed record GetDebugEditsResponse(int Shapes, string Label);

/// <summary>
/// Debug builds only (P5-02): lets <c>scripts/kill-test.ps1</c> make edits in the real window without a person. The
/// request comes from the environment variable <c>VISUALTHINKER_DEBUG_EDITS</c> (a shape count). Release builds do not
/// contain this service.
/// </summary>
[NeoRpcService("debug", Version = 1)]
public sealed class DebugService
{
    [NeoRpcMethod("getEdits")]
    public ValueTask<GetDebugEditsResponse> GetEditsAsync(GetDebugEditsRequest request)
    {
        var raw = Environment.GetEnvironmentVariable("VISUALTHINKER_DEBUG_EDITS");
        var shapes = int.TryParse(raw, out var n) && n is > 0 and <= 5000 ? n : 0;
        return ValueTask.FromResult(new GetDebugEditsResponse(shapes, "KillTest"));
    }
}
#endif
