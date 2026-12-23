namespace VisualThinker.Share;

/// <summary>An expected sharing failure. <see cref="Code"/> is stable (<c>share:network</c>, <c>share:invalid_code</c>...).</summary>
public sealed class ShareException(string code, string message) : Exception(message)
{
    public const string Network = "share:network";
    public const string Unauthorized = "share:unauthorized";
    public const string NotConfigured = "share:not_configured";
    public const string Unsupported = "share:unsupported";
    public const string BadRequest = "share:bad_request";

    public string Code { get; } = code;
}

public sealed record DeviceToken(string Token, DateTimeOffset ExpiresAt);

public sealed record NewShare(string Html, string ExpiresIn, string? Title, string? Password);

public sealed record CreatedShare(string Id, string Url, DateTimeOffset ExpiresAt, bool Protected);

public sealed record UpdatedShare(string Id, string Url, DateTimeOffset ExpiresAt, bool Protected);

public sealed record ShareInfo(string Id, string Url, string Title, DateTimeOffset CreatedAt, DateTimeOffset ExpiresAt, bool Protected, long Size);

/// <summary>The sharing service, as the host sees it. Every call is a network call and happens only on a user action.</summary>
public interface IShareClient
{
    Task StartSignInAsync(string email, CancellationToken cancellationToken);

    Task<DeviceToken> VerifyAsync(string email, string code, CancellationToken cancellationToken);

    Task<CreatedShare> CreateAsync(string token, NewShare share, CancellationToken cancellationToken);

    /// <summary>Replaces the page of an existing share. Link, expiry and password are kept.</summary>
    Task<UpdatedShare> UpdateAsync(string token, string id, string html, string? title, CancellationToken cancellationToken);

    Task<IReadOnlyList<ShareInfo>> ListAsync(string token, CancellationToken cancellationToken);

    Task DeleteAsync(string token, string id, CancellationToken cancellationToken);

    Task LogoutAsync(string token, CancellationToken cancellationToken);
}
