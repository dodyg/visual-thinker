using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using VisualThinker.Core.Files;

namespace VisualThinker.Share;

/// <summary>Keeps the sign-in token between runs.</summary>
public interface ITokenStore
{
    /// <summary>The saved token for this server, or null (none, expired, other server, unreadable).</summary>
    Task<DeviceToken?> LoadAsync(Uri server, CancellationToken cancellationToken);

    Task SaveAsync(Uri server, DeviceToken token, CancellationToken cancellationToken);

    Task ClearAsync();
}

/// <summary>
/// Writes the token to one file encrypted with Windows DPAPI for the current user, so another account or a copied
/// file cannot read it. Elsewhere sharing is unsupported rather than storing the token in the clear.
/// </summary>
public sealed class TokenStore(string path) : ITokenStore
{
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("VisualThinker.Share.v1");

    private sealed record Stored(string Server, string Token, DateTimeOffset ExpiresAt);

    public async Task<DeviceToken?> LoadAsync(Uri server, CancellationToken cancellationToken)
    {
        if (!OperatingSystem.IsWindows() || !File.Exists(path))
        {
            return null;
        }

        try
        {
            var cipher = await File.ReadAllBytesAsync(path, cancellationToken).ConfigureAwait(false);
            var plain = ProtectedData.Unprotect(cipher, Entropy, DataProtectionScope.CurrentUser);
            var stored = JsonSerializer.Deserialize<Stored>(plain);
            return stored is not null && stored.Server == server.AbsoluteUri && stored.ExpiresAt > DateTimeOffset.UtcNow
                ? new DeviceToken(stored.Token, stored.ExpiresAt)
                : null;
        }
        catch (Exception ex) when (ex is CryptographicException or JsonException or IOException)
        {
            return null;
        }
    }

    public async Task SaveAsync(Uri server, DeviceToken token, CancellationToken cancellationToken)
    {
        if (!OperatingSystem.IsWindows())
        {
            throw new ShareException(ShareException.Unsupported, "Sharing needs Windows to keep your sign-in safe.");
        }

        var plain = JsonSerializer.SerializeToUtf8Bytes(new Stored(server.AbsoluteUri, token.Token, token.ExpiresAt));
        var cipher = ProtectedData.Protect(plain, Entropy, DataProtectionScope.CurrentUser);
        await AtomicFile.WriteAsync(path, stream => stream.WriteAsync(cipher, cancellationToken).AsTask(), cancellationToken).ConfigureAwait(false);
    }

    public Task ClearAsync()
    {
        try
        {
            File.Delete(path);
        }
        catch (IOException)
        {
            // Nothing sensible to do; the token stays encrypted and expires on its own.
        }

        return Task.CompletedTask;
    }
}
