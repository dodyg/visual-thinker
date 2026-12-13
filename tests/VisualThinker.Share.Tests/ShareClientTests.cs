using System.Net;
using System.Text;
using System.Text.Json;
using VisualThinker.Share;

namespace VisualThinker.Share.Tests;

public sealed class FakeHandler(Func<HttpRequestMessage, string?, HttpResponseMessage> respond) : HttpMessageHandler
{
    public List<(HttpRequestMessage Request, string? Body)> Calls { get; } = [];

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content is null ? null : await request.Content.ReadAsStringAsync(cancellationToken);
        Calls.Add((request, body));
        return respond(request, body);
    }
}

public class ShareClientTests
{
    private static readonly Uri Server = new("https://share.test/");

    private static HttpResponseMessage Json(HttpStatusCode status, string json) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    [Test]
    public async Task Create_SendsBearerTokenAndBody_ReturnsLink()
    {
        var handler = new FakeHandler((_, _) => Json(HttpStatusCode.Created,
            """{"id":"abc","url":"https://share.test/s/abc","expiresAt":"2030-01-02T03:04:05.000Z","protected":true}"""));
        using var client = new ShareClient(Server, handler);

        var made = await client.CreateAsync("vt_tok", new NewShare("<!doctype html><svg/>", "7d", "Plan", "secret12"), default);

        var (request, body) = handler.Calls.Single();
        using var doc = JsonDocument.Parse(body!);
        using (Assert.Multiple())
        {
            await Assert.That(request.RequestUri!.AbsoluteUri).IsEqualTo("https://share.test/v1/shares");
            await Assert.That(request.Headers.Authorization!.ToString()).IsEqualTo("Bearer vt_tok");
            await Assert.That(doc.RootElement.GetProperty("expiresIn").GetString()).IsEqualTo("7d");
            await Assert.That(doc.RootElement.GetProperty("password").GetString()).IsEqualTo("secret12");
            await Assert.That(made.Url).IsEqualTo("https://share.test/s/abc");
            await Assert.That(made.Protected).IsTrue();
        }
    }

    [Test]
    public async Task Create_NoPassword_OmitsTheField()
    {
        var handler = new FakeHandler((_, _) => Json(HttpStatusCode.Created,
            """{"id":"abc","url":"u","expiresAt":"2030-01-02T03:04:05Z","protected":false}"""));
        using var client = new ShareClient(Server, handler);

        await client.CreateAsync("t", new NewShare("<svg/>", "1d", null, null), default);

        await Assert.That(handler.Calls.Single().Body!.Contains("password", StringComparison.Ordinal)).IsFalse();
    }

    [Test]
    public async Task Verify_ReturnsToken()
    {
        var handler = new FakeHandler((_, _) => Json(HttpStatusCode.OK, """{"token":"vt_x","expiresAt":"2030-01-02T03:04:05Z"}"""));
        using var client = new ShareClient(Server, handler);

        var token = await client.VerifyAsync("a@b.com", "1234 5678", default);

        await Assert.That(token.Token).IsEqualTo("vt_x");
    }

    [Test]
    public async Task ServerError_MapsToCodeAndMessage()
    {
        var handler = new FakeHandler((_, _) => Json(HttpStatusCode.BadRequest, """{"error":{"code":"invalid_code","message":"That code is wrong."}}"""));
        using var client = new ShareClient(Server, handler);

        var ex = await Assert.ThrowsAsync<ShareException>(() => client.VerifyAsync("a@b.com", "00000000", default));

        using (Assert.Multiple())
        {
            await Assert.That(ex!.Code).IsEqualTo("share:invalid_code");
            await Assert.That(ex!.Message).IsEqualTo("That code is wrong.");
        }
    }

    [Test]
    public async Task Unauthorized_WithToken_IsFlaggedSoTheAppCanSignInAgain()
    {
        var handler = new FakeHandler((_, _) => Json(HttpStatusCode.Unauthorized, """{"error":{"code":"unauthorized","message":"expired"}}"""));
        using var client = new ShareClient(Server, handler);

        var ex = await Assert.ThrowsAsync<ShareException>(() => client.ListAsync("vt_old", default));

        await Assert.That(ex!.Code).IsEqualTo(ShareException.Unauthorized);
    }

    [Test]
    public async Task NonJsonError_GivesGenericHttpCode()
    {
        var handler = new FakeHandler((_, _) => new HttpResponseMessage(HttpStatusCode.BadGateway) { Content = new StringContent("<html>oops</html>") });
        using var client = new ShareClient(Server, handler);

        var ex = await Assert.ThrowsAsync<ShareException>(() => client.StartSignInAsync("a@b.com", default));

        await Assert.That(ex!.Code).IsEqualTo("share:http_502");
    }

    [Test]
    public async Task Unreachable_MapsToNetworkError()
    {
        var handler = new FakeHandler((_, _) => throw new HttpRequestException("no route"));
        using var client = new ShareClient(Server, handler);

        var ex = await Assert.ThrowsAsync<ShareException>(() => client.StartSignInAsync("a@b.com", default));

        await Assert.That(ex!.Code).IsEqualTo(ShareException.Network);
    }

    [Test]
    public async Task List_ParsesShares()
    {
        var handler = new FakeHandler((_, _) => Json(HttpStatusCode.OK,
            """{"shares":[{"id":"a","url":"u","title":"T","createdAt":"2030-01-01T00:00:00Z","expiresAt":"2030-01-08T00:00:00Z","protected":false,"size":120}]}"""));
        using var client = new ShareClient(Server, handler);

        var shares = await client.ListAsync("t", default);

        await Assert.That(shares.Single().Title).IsEqualTo("T");
    }

    [Test]
    public async Task Delete_UsesDeleteVerb()
    {
        var handler = new FakeHandler((_, _) => new HttpResponseMessage(HttpStatusCode.NoContent));
        using var client = new ShareClient(Server, handler);

        await client.DeleteAsync("t", "abc", default);

        using (Assert.Multiple())
        {
            await Assert.That(handler.Calls.Single().Request.Method).IsEqualTo(HttpMethod.Delete);
            await Assert.That(handler.Calls.Single().Request.RequestUri!.AbsolutePath).IsEqualTo("/v1/shares/abc");
        }
    }
}

public class ShareEndpointTests
{
    [Test]
    [Arguments("https://share.example.com", "https://share.example.com/")]
    [Arguments("https://share.example.com/base/", "https://share.example.com/base/")]
    [Arguments("http://localhost:8787", "http://localhost:8787/")]
    public async Task Resolve_AcceptedAddresses(string input, string expected) =>
        await Assert.That(ShareEndpoint.Resolve(input)!.AbsoluteUri).IsEqualTo(expected);

    [Test]
    [Arguments("")]
    [Arguments("http://share.example.com")]
    [Arguments("ftp://share.example.com")]
    [Arguments("https://user:pw@share.example.com")]
    [Arguments("https://share.example.com/?x=1")]
    [Arguments("not a url")]
    public async Task Resolve_RejectedAddresses_ReturnNull(string input) =>
        await Assert.That(ShareEndpoint.Resolve(input, "")).IsNull();

    [Test]
    public async Task Resolve_FallsBackToDefault() =>
        await Assert.That(ShareEndpoint.Resolve(null, "https://d.example.com")!.Host).IsEqualTo("d.example.com");
}

public class TokenStoreTests
{
    private static readonly Uri Server = new("https://share.test/");

    [Test]
    public async Task SaveThenLoad_RoundTrips_AndFileIsNotPlainText()
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }

        var path = Path.Combine(Path.GetTempPath(), "vt-tests", Guid.NewGuid().ToString("N"), "t.bin");
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        try
        {
            var store = new TokenStore(path);
            await store.SaveAsync(Server, new DeviceToken("vt_secret", DateTimeOffset.UtcNow.AddDays(1)), default);
            var loaded = await store.LoadAsync(Server, default);
            var otherServer = await store.LoadAsync(new Uri("https://evil.test/"), default);
            var raw = Encoding.UTF8.GetString(await File.ReadAllBytesAsync(path));
            await store.ClearAsync();

            using (Assert.Multiple())
            {
                await Assert.That(loaded!.Token).IsEqualTo("vt_secret");
                await Assert.That(otherServer).IsNull();
                await Assert.That(raw.Contains("vt_secret", StringComparison.Ordinal)).IsFalse();
                await Assert.That(File.Exists(path)).IsFalse();
            }
        }
        finally
        {
            Directory.Delete(Path.GetDirectoryName(path)!, recursive: true);
        }
    }

    [Test]
    public async Task Load_ExpiredToken_ReturnsNull()
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }

        var dir = Path.Combine(Path.GetTempPath(), "vt-tests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            var store = new TokenStore(Path.Combine(dir, "t.bin"));
            await store.SaveAsync(Server, new DeviceToken("vt_old", DateTimeOffset.UtcNow.AddMinutes(-1)), default);

            await Assert.That(await store.LoadAsync(Server, default)).IsNull();
        }
        finally
        {
            Directory.Delete(dir, recursive: true);
        }
    }
}
