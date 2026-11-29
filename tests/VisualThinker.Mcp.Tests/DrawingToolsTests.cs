using System.Text.Json.Nodes;
using ModelContextProtocol.Protocol;
using VisualThinker.Core.Agent;
using VisualThinker.Mcp;

namespace VisualThinker.Mcp.Tests;

public class DrawingToolsTests
{
    private sealed class FakeGateway(AgentResponse answer) : IAgentGateway
    {
        public List<AgentRequest> Sent { get; } = [];

        public Task<AgentResponse> SendAsync(AgentRequest request, CancellationToken cancellationToken)
        {
            Sent.Add(request);
            return Task.FromResult(answer);
        }
    }

    private sealed class ThrowingGateway : IAgentGateway
    {
        public Task<AgentResponse> SendAsync(AgentRequest request, CancellationToken cancellationToken) => throw new IOException("pipe broke");
    }

    private static string TextOf(CallToolResult result) => ((TextContentBlock)result.Content[0]).Text;

    [Test]
    public async Task AddShape_ForwardsOnlyTheArgumentsThatWereGiven()
    {
        var gateway = new FakeGateway(AgentResponse.Success("""{"id":"s1"}"""));
        var tools = new DrawingTools(gateway);

        var result = await tools.AddShape("diamond", 10, 20, text: "Ok?");

        var sent = gateway.Sent.Single();
        var args = JsonNode.Parse(sent.ArgsJson)!.AsObject();
        using (Assert.Multiple())
        {
            await Assert.That(sent.Tool).IsEqualTo("add_shape");
            await Assert.That((string?)args["kind"]).IsEqualTo("diamond");
            await Assert.That((double?)args["x"]).IsEqualTo(10.0);
            await Assert.That((string?)args["text"]).IsEqualTo("Ok?");
            await Assert.That(args.ContainsKey("width")).IsFalse();
            await Assert.That(result.IsError).IsNotEqualTo(true);
            await Assert.That(TextOf(result)).IsEqualTo("""{"id":"s1"}""");
        }
    }

    [Test]
    public async Task ListItems_ForwardsOnlyTheFiltersThatWereGiven()
    {
        var gateway = new FakeGateway(AgentResponse.Success("""{"total":0}"""));

        await new DrawingTools(gateway).ListItems(type: "sticky", textContains: "todo", limit: 5);

        var sent = gateway.Sent.Single();
        var args = JsonNode.Parse(sent.ArgsJson)!.AsObject();
        using (Assert.Multiple())
        {
            await Assert.That(sent.Tool).IsEqualTo("list_items");
            await Assert.That((string?)args["type"]).IsEqualTo("sticky");
            await Assert.That((string?)args["textContains"]).IsEqualTo("todo");
            await Assert.That((int?)args["limit"]).IsEqualTo(5);
            await Assert.That(args.ContainsKey("connectedTo")).IsFalse();
            await Assert.That(args.ContainsKey("offset")).IsFalse();
        }
    }

    [Test]
    public async Task GetItemAndGetSelection_ForwardTheirCommands()
    {
        var gateway = new FakeGateway(AgentResponse.Success("{}"));
        var tools = new DrawingTools(gateway);

        await tools.GetItem("s1");
        await tools.GetSelection(CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(gateway.Sent[0].Tool).IsEqualTo("get_item");
            await Assert.That((string?)JsonNode.Parse(gateway.Sent[0].ArgsJson)!["id"]).IsEqualTo("s1");
            await Assert.That(gateway.Sent[1].Tool).IsEqualTo("get_selection");
        }
    }

    [Test]
    public async Task DeleteItems_SendsTheIdList()
    {
        var gateway = new FakeGateway(AgentResponse.Success("""{"deleted":2}"""));

        await new DrawingTools(gateway).DeleteItems(["a", "b"]);

        var ids = JsonNode.Parse(gateway.Sent.Single().ArgsJson)!["ids"]!.AsArray().Select(n => (string?)n).ToArray();
        await Assert.That(ids).IsEquivalentTo(new string?[] { "a", "b" });
    }

    [Test]
    public async Task TidyLayout_WithoutIds_OmitsThem()
    {
        var gateway = new FakeGateway(AgentResponse.Success("{}"));

        await new DrawingTools(gateway).TidyLayout(direction: "RIGHT");

        var args = JsonNode.Parse(gateway.Sent.Single().ArgsJson)!.AsObject();
        using (Assert.Multiple())
        {
            await Assert.That(args.ContainsKey("ids")).IsFalse();
            await Assert.That((string?)args["direction"]).IsEqualTo("RIGHT");
        }
    }

    [Test]
    public async Task GetBoard_AppFailure_BecomesAnErrorResultWithTheMessage()
    {
        var gateway = new FakeGateway(AgentResponse.Failure("VisualThinker is not running."));

        var result = await new DrawingTools(gateway).GetBoard(CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(result.IsError).IsTrue();
            await Assert.That(TextOf(result)).IsEqualTo("VisualThinker is not running.");
        }
    }

    [Test]
    public async Task RenderBoard_ReturnsTheJsonAndTheImage()
    {
        var gateway = new FakeGateway(AgentResponse.Success("""{"ok":true}""", Convert.ToBase64String([1, 2, 3])));

        var result = await new DrawingTools(gateway).RenderBoard(maxSide: 800);

        var image = result.Content.OfType<ImageContentBlock>().Single();
        using (Assert.Multiple())
        {
            await Assert.That(result.Content.Count).IsEqualTo(2);
            await Assert.That(image.MimeType).IsEqualTo("image/png");
            await Assert.That(image.DecodedData.ToArray()).IsEquivalentTo(new byte[] { 1, 2, 3 });
            await Assert.That((int?)JsonNode.Parse(gateway.Sent.Single().ArgsJson)!["maxSide"]).IsEqualTo(800);
        }
    }

    [Test]
    public async Task AnyTool_PipeBreaks_ReturnsAnErrorInsteadOfThrowing()
    {
        var result = await new DrawingTools(new ThrowingGateway()).Undo(CancellationToken.None);

        using (Assert.Multiple())
        {
            await Assert.That(result.IsError).IsTrue();
            await Assert.That(TextOf(result)).Contains("could not be reached");
        }
    }
}
