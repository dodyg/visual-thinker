namespace VisualThinker.Core.Rendering;

/// <summary>An expected export failure with a stable code (<c>export:too_large</c>, <c>export:render_failed</c>).</summary>
public sealed class ExportException : Exception
{
    public const string TooLarge = "export:too_large";
    public const string RenderFailed = "export:render_failed";

    public ExportException(string code, string message, Exception? inner = null)
        : base(message, inner)
    {
        Code = code;
    }

    public string Code { get; }
}
