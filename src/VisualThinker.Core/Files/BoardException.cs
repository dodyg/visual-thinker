namespace VisualThinker.Core.Files;

/// <summary>An expected failure with a stable code the UI can map to a message (for example <c>board:too_new</c>).</summary>
public sealed class BoardException : Exception
{
    public const string NotFound = "board:not_found";
    public const string TooNew = "board:too_new";
    public const string Corrupt = "board:corrupt";
    public const string TooLarge = "board:too_large";

    public BoardException(string code, string message, Exception? inner = null)
        : base(message, inner)
    {
        Code = code;
    }

    public string Code { get; }
}
