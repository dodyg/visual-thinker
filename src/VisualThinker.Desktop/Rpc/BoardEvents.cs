using NeoAstra.Rpc;
using VisualThinker.Desktop.Rpc.Dtos;

namespace VisualThinker.Desktop.Rpc;

/// <summary>Push events from the host to the page (declarations only; the generator makes the publishers).</summary>
public sealed class BoardEvents
{
    /// <summary>The window is closing: the page flushes its autosave (<c>flush</c>) or saves the board (<c>save</c>) and answers with <c>board.flushed</c>.</summary>
    [NeoRpcEvent("board.flushRequested")]
    public FlushRequestedEvent FlushRequested => throw new NotSupportedException("Declaration only.");

    /// <summary>Another launch of the app (double-clicking a board file) asked this window to open a file.</summary>
    [NeoRpcEvent("board.openRequested")]
    public OpenRequestedEvent OpenRequested => throw new NotSupportedException("Declaration only.");
}
