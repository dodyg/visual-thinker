using VisualThinker.Core.Logging;
using VisualThinker.Desktop.Rpc;
using VisualThinker.Desktop.Rpc.Dtos;
using VisualThinker.Share;

namespace VisualThinker.Desktop.Tests;

public sealed class FakeTokens : ITokenStore
{
    public DeviceToken? Token { get; set; }

    public Task<DeviceToken?> LoadAsync(Uri server, CancellationToken cancellationToken) => Task.FromResult(Token);

    public Task SaveAsync(Uri server, DeviceToken token, CancellationToken cancellationToken)
    {
        Token = token;
        return Task.CompletedTask;
    }

    public Task ClearAsync()
    {
        Token = null;
        return Task.CompletedTask;
    }
}

public sealed class FakeShareClient : IShareClient
{
    public ShareException? Fail { get; set; }

    public List<string> Calls { get; } = [];

    public NewShare? Created { get; private set; }

    private void Maybe(string call)
    {
        Calls.Add(call);
        if (Fail is not null)
        {
            throw Fail;
        }
    }

    public Task StartSignInAsync(string email, CancellationToken cancellationToken)
    {
        Maybe("start:" + email);
        return Task.CompletedTask;
    }

    public Task<DeviceToken> VerifyAsync(string email, string code, CancellationToken cancellationToken)
    {
        Maybe("verify:" + code);
        return Task.FromResult(new DeviceToken("vt_new", DateTimeOffset.UtcNow.AddDays(30)));
    }

    public Task<CreatedShare> CreateAsync(string token, NewShare share, CancellationToken cancellationToken)
    {
        Maybe("create:" + token);
        Created = share;
        return Task.FromResult(new CreatedShare("id1", "https://share.test/s/id1", DateTimeOffset.UtcNow.AddDays(7), share.Password is not null));
    }

    public Task<IReadOnlyList<ShareInfo>> ListAsync(string token, CancellationToken cancellationToken)
    {
        Maybe("list");
        IReadOnlyList<ShareInfo> none = [new ShareInfo("id1", "u", "T", DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(1), false, 10)];
        return Task.FromResult(none);
    }

    public Task<UpdatedShare> UpdateAsync(string token, string id, string html, string? title, CancellationToken cancellationToken)
    {
        Maybe("update:" + id);
        return Task.FromResult(new UpdatedShare(id, "u", DateTimeOffset.UtcNow.AddDays(1), false));
    }

    public Task DeleteAsync(string token, string id, CancellationToken cancellationToken)
    {
        Maybe("delete:" + id);
        return Task.CompletedTask;
    }

    public Task LogoutAsync(string token, CancellationToken cancellationToken)
    {
        Maybe("logout");
        return Task.CompletedTask;
    }
}

public class ShareServiceTests
{
    private const string Html = "<!doctype html><svg></svg>";
    private static readonly Uri Server = new("https://share.test/");

    private static ShareService Make(FakeShareClient client, FakeTokens tokens, bool configured = true) =>
        new(configured ? Server : null, tokens, _ => client, new RecordingLog());

    private static FakeTokens SignedIn() => new() { Token = new DeviceToken("vt_tok", DateTimeOffset.UtcNow.AddDays(1)) };

    [Test]
    public async Task GetStatus_NotConfigured_MakesNoNetworkCall()
    {
        var client = new FakeShareClient();
        var status = await Make(client, new FakeTokens(), configured: false).GetStatusAsync(new ShareStatusRequest(), default);

        using (Assert.Multiple())
        {
            await Assert.That(status.Configured).IsFalse();
            await Assert.That(client.Calls).IsEmpty();
        }
    }

    [Test]
    public async Task GetStatus_ReflectsSavedToken_WithoutNetwork()
    {
        var client = new FakeShareClient();
        var status = await Make(client, SignedIn()).GetStatusAsync(new ShareStatusRequest(), default);

        using (Assert.Multiple())
        {
            await Assert.That(status.SignedIn).IsTrue();
            await Assert.That(client.Calls).IsEmpty();
        }
    }

    [Test]
    public async Task SignIn_StartThenVerify_SavesToken()
    {
        var client = new FakeShareClient();
        var tokens = new FakeTokens();
        var service = Make(client, tokens);

        var start = await service.StartSignInAsync(new StartSignInRequest(" a@b.com "), default);
        var verify = await service.VerifySignInAsync(new VerifySignInRequest("a@b.com", "12345678"), default);

        using (Assert.Multiple())
        {
            await Assert.That(start.Status).IsEqualTo(Status.Ok);
            await Assert.That(verify.Status).IsEqualTo(Status.Ok);
            await Assert.That(client.Calls).IsEquivalentTo(["start:a@b.com", "verify:12345678"]);
            await Assert.That(tokens.Token!.Token).IsEqualTo("vt_new");
        }
    }

    [Test]
    public async Task Verify_WrongCode_ReturnsErrorAndKeepsNoToken()
    {
        var tokens = new FakeTokens();
        var service = Make(new FakeShareClient { Fail = new ShareException("share:invalid_code", "wrong") }, tokens);

        var res = await service.VerifySignInAsync(new VerifySignInRequest("a@b.com", "0"), default);

        using (Assert.Multiple())
        {
            await Assert.That(res.Status).IsEqualTo(Status.Error);
            await Assert.That(res.Error!.Code).IsEqualTo("share:invalid_code");
            await Assert.That(tokens.Token).IsNull();
        }
    }

    [Test]
    public async Task Update_SignedIn_ReplacesThePage()
    {
        var client = new FakeShareClient();
        var res = await Make(client, SignedIn()).UpdateShareAsync(new UpdateShareRequest("id1", Html, "Plan"), default);

        using (Assert.Multiple())
        {
            await Assert.That(res.Status).IsEqualTo(Status.Ok);
            await Assert.That(client.Calls).Contains("update:id1");
        }
    }

    [Test]
    public async Task Update_NotSignedIn_IsUnauthorized()
    {
        var client = new FakeShareClient();
        var res = await Make(client, new FakeTokens()).UpdateShareAsync(new UpdateShareRequest("id1", Html, null), default);

        await Assert.That(res.Error!.Code).IsEqualTo(ShareException.Unauthorized);
    }

    [Test]
    public async Task Create_SignedIn_SendsTrimmedTitleAndPassword()
    {
        var client = new FakeShareClient();
        var res = await Make(client, SignedIn()).CreateShareAsync(new CreateShareRequest(Html, "7d", "  Plan  ", "secret12"), default);

        using (Assert.Multiple())
        {
            await Assert.That(res.Status).IsEqualTo(Status.Ok);
            await Assert.That(res.Share!.Protected).IsTrue();
            await Assert.That(client.Created!.Title).IsEqualTo("Plan");
            await Assert.That(client.Created.Password).IsEqualTo("secret12");
        }
    }

    [Test]
    public async Task Create_EmptyPassword_MeansPublic()
    {
        var client = new FakeShareClient();
        await Make(client, SignedIn()).CreateShareAsync(new CreateShareRequest(Html, "1d", null, ""), default);

        await Assert.That(client.Created!.Password).IsNull();
    }

    [Test]
    [Arguments("2d", "secret12", Html)]
    [Arguments("7d", "abc", Html)]
    [Arguments("7d", null, "")]
    public async Task Create_BadInput_IsRefusedBeforeAnyUpload(string expiry, string? password, string html)
    {
        var client = new FakeShareClient();
        var res = await Make(client, SignedIn()).CreateShareAsync(new CreateShareRequest(html, expiry, null, password), default);

        using (Assert.Multiple())
        {
            await Assert.That(res.Error!.Code).IsEqualTo(ShareException.BadRequest);
            await Assert.That(client.Calls).IsEmpty();
        }
    }

    [Test]
    public async Task Create_NotSignedIn_ReportsUnauthorized()
    {
        var client = new FakeShareClient();
        var res = await Make(client, new FakeTokens()).CreateShareAsync(new CreateShareRequest(Html, "7d", null, null), default);

        using (Assert.Multiple())
        {
            await Assert.That(res.Error!.Code).IsEqualTo(ShareException.Unauthorized);
            await Assert.That(client.Calls).IsEmpty();
        }
    }

    [Test]
    public async Task Create_ServerRejectsToken_ForgetsIt()
    {
        var tokens = SignedIn();
        var service = Make(new FakeShareClient { Fail = new ShareException(ShareException.Unauthorized, "expired") }, tokens);

        var res = await service.ListSharesAsync(new ListSharesRequest(), default);

        using (Assert.Multiple())
        {
            await Assert.That(res.Error!.Code).IsEqualTo(ShareException.Unauthorized);
            await Assert.That(tokens.Token).IsNull();
        }
    }

    [Test]
    public async Task SignOut_ClearsTokenEvenWhenServerIsUnreachable()
    {
        var tokens = SignedIn();
        var service = Make(new FakeShareClient { Fail = new ShareException(ShareException.Network, "down") }, tokens);

        var res = await service.SignOutAsync(new SignOutRequest(), default);

        using (Assert.Multiple())
        {
            await Assert.That(res.Status).IsEqualTo(Status.Ok);
            await Assert.That(tokens.Token).IsNull();
        }
    }

    [Test]
    public async Task NotConfigured_EveryAction_ReturnsNotConfigured()
    {
        var service = Make(new FakeShareClient(), new FakeTokens(), configured: false);

        var a = await service.StartSignInAsync(new StartSignInRequest("a@b.com"), default);
        var b = await service.ListSharesAsync(new ListSharesRequest(), default);

        using (Assert.Multiple())
        {
            await Assert.That(a.Error!.Code).IsEqualTo(ShareException.NotConfigured);
            await Assert.That(b.Error!.Code).IsEqualTo(ShareException.NotConfigured);
        }
    }
}
