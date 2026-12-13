namespace VisualThinker.Share;

/// <summary>Where the sharing service lives; see docs/SHARING.md.</summary>
public static class ShareEndpoint
{
    public const string EnvironmentVariable = "VISUALTHINKER_SHARE_URL";

    /// <summary>The deployed Worker (its <c>PUBLIC_BASE_URL</c>); <c>VISUALTHINKER_SHARE_URL</c> overrides it.</summary>
    public const string DefaultUrl = "https://visual-thinker-share.dodyg.workers.dev";

    /// <summary>
    /// The configured address, or null when sharing is off. Only https is accepted (http only for a local
    /// <c>wrangler dev</c> server), so a typo cannot send a board or a code over plain text.
    /// </summary>
    public static Uri? Resolve(string? fromEnvironment, string defaultUrl = DefaultUrl)
    {
        var text = string.IsNullOrWhiteSpace(fromEnvironment) ? defaultUrl : fromEnvironment.Trim();
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri) || uri.Query.Length > 0 || uri.UserInfo.Length > 0)
        {
            return null;
        }

        var ok = uri.Scheme == Uri.UriSchemeHttps || (uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback);
        return ok ? new Uri(uri.GetLeftPart(UriPartial.Path).TrimEnd('/') + "/") : null;
    }
}
