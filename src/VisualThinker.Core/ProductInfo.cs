namespace VisualThinker.Core;

/// <summary>Single place for the product name, file extension and format limits (decision D6).</summary>
public static class ProductInfo
{
    public const string Name = "VisualThinker";
    public const string FileExtension = ".board";
    public const string FileExtensionWithoutDot = "board";
    public const string FileTypeName = "VisualThinker board";

    /// <summary>Highest <c>schemaVersion</c> this build can read. Files with a higher one are refused.</summary>
    public const int MaxSchemaVersion = 1;
}
