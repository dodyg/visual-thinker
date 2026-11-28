using System.Text.Json;
using System.Text.RegularExpressions;

namespace VisualThinker.Core.Files;

/// <summary>
/// The only parts of <c>board.json</c> the host reads (principle P-1): <c>schemaVersion</c> and the asset ids. The rest
/// of the document belongs to the frontend.
/// </summary>
public sealed partial record BoardJsonHeader(int SchemaVersion, IReadOnlyList<string> AssetIds)
{
    [GeneratedRegex("^[A-Za-z0-9_-]{6,32}$")]
    public static partial Regex AssetIdPattern { get; }

    /// <summary>Parses the header. Throws <see cref="BoardException"/> (<c>board:corrupt</c>) when the JSON is invalid.</summary>
    public static BoardJsonHeader Parse(ReadOnlySpan<byte> utf8Json)
    {
        try
        {
            var reader = new Utf8JsonReader(utf8Json, new JsonReaderOptions { MaxDepth = 64 });
            using var doc = JsonDocument.ParseValue(ref reader);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                throw new BoardException(BoardException.Corrupt, "board.json is not a JSON object.");
            }

            var version = root.TryGetProperty("schemaVersion", out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n)
                ? n
                : 0;
            var ids = new List<string>();
            if (root.TryGetProperty("assets", out var assets) && assets.ValueKind == JsonValueKind.Array)
            {
                foreach (var a in assets.EnumerateArray())
                {
                    if (a.ValueKind == JsonValueKind.Object
                        && a.TryGetProperty("id", out var id)
                        && id.ValueKind == JsonValueKind.String
                        && id.GetString() is { } s
                        && AssetIdPattern.IsMatch(s)
                        && !ids.Contains(s, StringComparer.Ordinal))
                    {
                        ids.Add(s);
                    }
                }
            }

            return new BoardJsonHeader(version, ids);
        }
        catch (JsonException ex)
        {
            throw new BoardException(BoardException.Corrupt, "board.json is not valid JSON.", ex);
        }
    }

    public static BoardJsonHeader Parse(string json) => Parse(System.Text.Encoding.UTF8.GetBytes(json));

    /// <summary>Throws <c>board:too_new</c> when the file was written by a newer version of the app.</summary>
    public void EnsureSupported()
    {
        if (SchemaVersion > ProductInfo.MaxSchemaVersion)
        {
            throw new BoardException(
                BoardException.TooNew,
                $"This board was made by a newer version of {ProductInfo.Name} (schema {SchemaVersion}).");
        }
    }
}
