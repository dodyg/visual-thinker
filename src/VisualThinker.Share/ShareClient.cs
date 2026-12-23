using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace VisualThinker.Share;

/// <summary>HTTP implementation of <see cref="IShareClient"/> for the Worker in <c>backend/</c>.</summary>
public sealed class ShareClient : IShareClient, IDisposable
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    private readonly HttpClient http;

    public ShareClient(Uri server, HttpMessageHandler? handler = null)
    {
        http = handler is null ? new HttpClient() : new HttpClient(handler, disposeHandler: false);
        http.BaseAddress = server;
        http.Timeout = TimeSpan.FromMinutes(2);
    }

    public void Dispose() => http.Dispose();

    public Task StartSignInAsync(string email, CancellationToken cancellationToken) =>
        SendAsync<object>(HttpMethod.Post, "v1/auth/start", null, new { email }, cancellationToken);

    public async Task<DeviceToken> VerifyAsync(string email, string code, CancellationToken cancellationToken)
    {
        var r = await SendAsync<VerifyReply>(HttpMethod.Post, "v1/auth/verify", null, new { email, code }, cancellationToken).ConfigureAwait(false);
        return new DeviceToken(r.Token, r.ExpiresAt);
    }

    public async Task<CreatedShare> CreateAsync(string token, NewShare share, CancellationToken cancellationToken)
    {
        var body = new { html = share.Html, expiresIn = share.ExpiresIn, title = share.Title, password = share.Password };
        return await SendAsync<CreatedShare>(HttpMethod.Post, "v1/shares", token, body, cancellationToken).ConfigureAwait(false);
    }

    public async Task<UpdatedShare> UpdateAsync(string token, string id, string html, string? title, CancellationToken cancellationToken) =>
        await SendAsync<UpdatedShare>(HttpMethod.Put, "v1/shares/" + Uri.EscapeDataString(id), token, new { html, title }, cancellationToken).ConfigureAwait(false);

    public async Task<IReadOnlyList<ShareInfo>> ListAsync(string token, CancellationToken cancellationToken)
    {
        var r = await SendAsync<ListReply>(HttpMethod.Get, "v1/shares", token, null, cancellationToken).ConfigureAwait(false);
        return r.Shares;
    }

    public Task DeleteAsync(string token, string id, CancellationToken cancellationToken) =>
        SendAsync<object>(HttpMethod.Delete, "v1/shares/" + Uri.EscapeDataString(id), token, null, cancellationToken);

    public Task LogoutAsync(string token, CancellationToken cancellationToken) =>
        SendAsync<object>(HttpMethod.Post, "v1/auth/logout", token, null, cancellationToken);

    private sealed record VerifyReply(string Token, DateTimeOffset ExpiresAt);

    private sealed record ListReply(List<ShareInfo> Shares);

    private sealed record ErrorBody(ErrorDetail? Error);

    private sealed record ErrorDetail(string? Code, string? Message);

    private async Task<T> SendAsync<T>(HttpMethod method, string path, string? token, object? body, CancellationToken cancellationToken)
        where T : class
    {
        using var request = new HttpRequestMessage(method, path);
        if (token is not null)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        if (body is not null)
        {
            request.Content = JsonContent.Create(body, options: Json);
        }

        try
        {
            using var response = await http.SendAsync(request, cancellationToken).ConfigureAwait(false);
            if (response.IsSuccessStatusCode)
            {
                if (typeof(T) == typeof(object) || response.StatusCode == HttpStatusCode.NoContent)
                {
                    return default!;
                }

                return await response.Content.ReadFromJsonAsync<T>(Json, cancellationToken).ConfigureAwait(false)
                    ?? throw new ShareException(ShareException.Network, "The sharing service sent an unexpected answer.");
            }

            throw await ReadErrorAsync(response, token is not null, cancellationToken).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException || (ex is TaskCanceledException && !cancellationToken.IsCancellationRequested))
        {
            throw new ShareException(ShareException.Network, "Could not reach the sharing service. Check your connection and try again.");
        }
    }

    private static async Task<ShareException> ReadErrorAsync(HttpResponseMessage response, bool authenticated, CancellationToken cancellationToken)
    {
        ErrorDetail? detail = null;
        try
        {
            detail = (await response.Content.ReadFromJsonAsync<ErrorBody>(Json, cancellationToken).ConfigureAwait(false))?.Error;
        }
        catch (JsonException)
        {
            // Not our service's error shape (a proxy page, for example); fall through to the generic message.
        }

        if (authenticated && response.StatusCode == HttpStatusCode.Unauthorized)
        {
            return new ShareException(ShareException.Unauthorized, detail?.Message ?? "Sign in with your email first.");
        }

        var code = detail?.Code is { Length: > 0 } c ? "share:" + c : "share:http_" + (int)response.StatusCode;
        return new ShareException(code, detail?.Message ?? "The sharing service could not do that.");
    }
}
