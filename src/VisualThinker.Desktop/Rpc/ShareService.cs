using NeoAstra.Rpc;
using VisualThinker.Core.Logging;
using VisualThinker.Desktop.Rpc.Dtos;
using VisualThinker.Share;

namespace VisualThinker.Desktop.Rpc;

/// <summary>
/// Publishes an HTML export at a link (see docs/SHARING.md). This is the only part of the app that touches the network,
/// and only when the person asks: nothing here runs in the background or at start-up.
/// </summary>
[NeoRpcService("share", Version = 1)]
public sealed class ShareService(Uri? server, ITokenStore tokens, Func<Uri, IShareClient> clients, ILog log)
{
    private const int MaxHtmlChars = 12 * 1024 * 1024;
    private static readonly string[] Expiries = ["1d", "3d", "7d", "14d", "30d"];

    [NeoRpcMethod("getStatus")]
    public async ValueTask<ShareStatusResponse> GetStatusAsync(ShareStatusRequest request, CancellationToken cancellationToken)
    {
        if (server is null)
        {
            return new ShareStatusResponse(false, false);
        }

        return new ShareStatusResponse(true, await tokens.LoadAsync(server, cancellationToken).ConfigureAwait(false) is not null);
    }

    [NeoRpcMethod("startSignIn")]
    public ValueTask<ShareAckResponse> StartSignInAsync(StartSignInRequest request, CancellationToken cancellationToken) =>
        RunAsync(async (uri, client) =>
        {
            await client.StartSignInAsync(request.Email.Trim(), cancellationToken).ConfigureAwait(false);
        });

    [NeoRpcMethod("verifySignIn")]
    public ValueTask<ShareAckResponse> VerifySignInAsync(VerifySignInRequest request, CancellationToken cancellationToken) =>
        RunAsync(async (uri, client) =>
        {
            var token = await client.VerifyAsync(request.Email.Trim(), request.Code, cancellationToken).ConfigureAwait(false);
            await tokens.SaveAsync(uri, token, cancellationToken).ConfigureAwait(false);
        });

    [NeoRpcMethod("signOut")]
    public async ValueTask<ShareAckResponse> SignOutAsync(SignOutRequest request, CancellationToken cancellationToken)
    {
        if (server is not null && await tokens.LoadAsync(server, cancellationToken).ConfigureAwait(false) is { } token)
        {
            try
            {
                using var scope = Scope(server, out var client);
                await client.LogoutAsync(token.Token, cancellationToken).ConfigureAwait(false);
            }
            catch (ShareException)
            {
                // Signing out locally is what matters; an unreachable server must not trap the person in.
            }
        }

        await tokens.ClearAsync().ConfigureAwait(false);
        return Ok();
    }

    [NeoRpcMethod("createShare")]
    public async ValueTask<CreateShareResponse> CreateShareAsync(CreateShareRequest request, CancellationToken cancellationToken)
    {
        var ack = await RunAuthedAsync(async (client, token) =>
        {
            if (!Expiries.Contains(request.ExpiresIn) || string.IsNullOrWhiteSpace(request.Html)
                || request.Html.Length > MaxHtmlChars || request.Password is { Length: > 0 and < 6 })
            {
                throw new ShareException(ShareException.BadRequest, "Check the expiry, the password (at least 6 characters) and the file size.");
            }

            var title = string.IsNullOrWhiteSpace(request.Title) ? null : request.Title.Trim()[..Math.Min(request.Title.Trim().Length, 120)];
            var password = string.IsNullOrEmpty(request.Password) ? null : request.Password;
            var made = await client.CreateAsync(token, new NewShare(request.Html, request.ExpiresIn, title, password), cancellationToken).ConfigureAwait(false);
            return new ShareDto(made.Id, made.Url, title ?? string.Empty, DateTimeOffset.UtcNow.ToString("o"), made.ExpiresAt.ToString("o"), made.Protected);
        });
        return new CreateShareResponse(ack.Error is null ? Status.Ok : Status.Error, ack.Value, ack.Error);
    }

    [NeoRpcMethod("updateShare")]
    public async ValueTask<ShareAckResponse> UpdateShareAsync(UpdateShareRequest request, CancellationToken cancellationToken)
    {
        var res = await RunAuthedAsync<object?>(async (client, token) =>
        {
            if (string.IsNullOrWhiteSpace(request.Id) || string.IsNullOrWhiteSpace(request.Html) || request.Html.Length > MaxHtmlChars)
            {
                throw new ShareException(ShareException.BadRequest, "Check the file size.");
            }

            var title = string.IsNullOrWhiteSpace(request.Title) ? null : request.Title.Trim()[..Math.Min(request.Title.Trim().Length, 120)];
            await client.UpdateAsync(token, request.Id, request.Html, title, cancellationToken).ConfigureAwait(false);
            return null;
        });
        return res.Error is null ? Ok() : new ShareAckResponse(Status.Error, res.Error);
    }

    [NeoRpcMethod("listShares")]
    public async ValueTask<ListSharesResponse> ListSharesAsync(ListSharesRequest request, CancellationToken cancellationToken)
    {
        var res = await RunAuthedAsync(async (client, token) =>
        {
            var items = await client.ListAsync(token, cancellationToken).ConfigureAwait(false);
            return (IReadOnlyList<ShareDto>)[.. items.Select(s => new ShareDto(s.Id, s.Url, s.Title, s.CreatedAt.ToString("o"), s.ExpiresAt.ToString("o"), s.Protected))];
        });
        return new ListSharesResponse(res.Error is null ? Status.Ok : Status.Error, res.Value ?? [], res.Error);
    }

    [NeoRpcMethod("deleteShare")]
    public async ValueTask<ShareAckResponse> DeleteShareAsync(DeleteShareRequest request, CancellationToken cancellationToken)
    {
        var res = await RunAuthedAsync<object?>(async (client, token) =>
        {
            await client.DeleteAsync(token, request.Id, cancellationToken).ConfigureAwait(false);
            return null;
        });
        return res.Error is null ? Ok() : new ShareAckResponse(Status.Error, res.Error);
    }

    private static ShareAckResponse Ok() => new(Status.Ok, null);

    private readonly record struct Outcome<T>(T? Value, ErrorDto? Error);

    private IDisposable Scope(Uri uri, out IShareClient client)
    {
        client = clients(uri);
        return client as IDisposable ?? new NoDispose();
    }

    private sealed class NoDispose : IDisposable
    {
        public void Dispose()
        {
        }
    }

    private async ValueTask<ShareAckResponse> RunAsync(Func<Uri, IShareClient, Task> action)
    {
        if (server is null)
        {
            return new ShareAckResponse(Status.Error, NotConfigured());
        }

        try
        {
            using var scope = Scope(server, out var client);
            await action(server, client).ConfigureAwait(false);
            return Ok();
        }
        catch (ShareException ex)
        {
            log.Write(LogLevel.Warning, $"Share failed: {ex.Code}");
            return new ShareAckResponse(Status.Error, new ErrorDto(ex.Code, ex.Message));
        }
    }

    /// <summary>Runs a call that needs the sign-in token. An expired token is forgotten so the page asks for the email again.</summary>
    private async Task<Outcome<T>> RunAuthedAsync<T>(Func<IShareClient, string, Task<T>> action)
    {
        if (server is null)
        {
            return new Outcome<T>(default, NotConfigured());
        }

        try
        {
            var token = await tokens.LoadAsync(server, CancellationToken.None).ConfigureAwait(false)
                ?? throw new ShareException(ShareException.Unauthorized, "Sign in with your email first.");
            using var scope = Scope(server, out var client);
            return new Outcome<T>(await action(client, token.Token).ConfigureAwait(false), null);
        }
        catch (ShareException ex)
        {
            log.Write(LogLevel.Warning, $"Share failed: {ex.Code}");
            if (ex.Code == ShareException.Unauthorized)
            {
                await tokens.ClearAsync().ConfigureAwait(false);
            }

            return new Outcome<T>(default, new ErrorDto(ex.Code, ex.Message));
        }
    }

    private static ErrorDto NotConfigured() => new(ShareException.NotConfigured, "Sharing is not set up in this copy of the app.");
}
