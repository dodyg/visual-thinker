using System.ComponentModel;
using System.Text.Json;
using System.Text.Json.Nodes;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using VisualThinker.Core.Agent;

namespace VisualThinker.Mcp;

/// <summary>
/// The tools an agent uses to draw. Each one only validates its arguments and forwards a command to the running
/// window (see <c>AgentBroker</c> in the desktop host); the drawing itself is done by the page, so every edit is one
/// undo step the person can reverse.
/// </summary>
[McpServerToolType]
public sealed class DrawingTools(IAgentGateway gateway)
{
    public const string Instructions =
        "Draw on the board that is open in the VisualThinker window. Coordinates are in board pixels: x grows to the right, "
        + "y grows downward, (x, y) is the top-left corner of an item. Call get_board first to see what exists and to get "
        + "item ids (on a large board use list_items to search, and get_selection to see what the user has selected). Typical sizes: a shape is 160x80, a note is 200x200; leave 40-80 px between items. Connect shapes with "
        + "add_connector rather than drawing lines. After drawing, call render_board to look at the result and fix overlaps. "
        + "Every tool call is one undo step for the person using the window.";

    private const string ShapeKinds = "rectangle, roundedRectangle, ellipse, circle, diamond, triangle, hexagon, parallelogram, cylinder, text, pill, document, smallCircle";
    private const string Colors = "white, silver, slate, charcoal, sky, indigo, lavender, magenta, teal, forest, olive, clay, rose, tangerine, sunflower, coral, sage, cyan, lime, pink";
    private const string StickyColors = "butter, peach, blush, lilac, sky, mint, pistachio, paper";

    [McpServerTool(Name = "get_board", ReadOnly = true), Description("Lists everything on the board: shapes, notes, images, connectors and mind maps with their ids, positions, sizes and text. Call this before editing.")]
    public Task<CallToolResult> GetBoard(CancellationToken cancellationToken) => RunAsync("get_board", new JsonObject(), cancellationToken);

    [McpServerTool(Name = "list_items", ReadOnly = true), Description("Searches the board and returns matching items (same fields as get_board). Use it instead of get_board on a large board: filter by type, by text, or by what an item is connected to. Results are in z-order and paged.")]
    public Task<CallToolResult> ListItems(
        [Description("Only items of this type: shape, sticky, image, connector or mindmap.")] string? type = null,
        [Description("Only items whose text contains this (case-insensitive). A mind map matches when any of its topics does; a connector matches on its label.")] string? textContains = null,
        [Description("Only the items joined to this item by a connector, and those connectors. Pass an item id (a mind map id covers its topics).")] string? connectedTo = null,
        [Description("Most items to return, 1-500. Default 100.")] int? limit = null,
        [Description("How many matches to skip, for paging. Default 0.")] int? offset = null,
        CancellationToken cancellationToken = default) =>
        RunAsync("list_items", Args(("type", type), ("textContains", textContains), ("connectedTo", connectedTo), ("limit", limit), ("offset", offset)), cancellationToken);

    [McpServerTool(Name = "get_item", ReadOnly = true), Description("Returns one item with its connections: every connector that starts or ends at it, the item at the other end and the connector label.")]
    public Task<CallToolResult> GetItem(
        [Description("The item id.")] string id,
        CancellationToken cancellationToken = default) =>
        RunAsync("get_item", Args(("id", id)), cancellationToken);

    [McpServerTool(Name = "get_selection", ReadOnly = true), Description("Returns what the user has selected in the window right now: the selected items and, if one is selected, the mind map topic. Use it when they say 'this' or 'these'.")]
    public Task<CallToolResult> GetSelection(CancellationToken cancellationToken) => RunAsync("get_selection", new JsonObject(), cancellationToken);

    [McpServerTool(Name = "add_shape", Destructive = false), Description("Adds a shape. Returns its id.")]
    public Task<CallToolResult> AddShape(
        [Description("One of: " + ShapeKinds + ". Use diamond for decisions, pill for start/end, parallelogram for input/output in flowcharts.")] string kind,
        [Description("Left edge, in board pixels.")] double x,
        [Description("Top edge, in board pixels.")] double y,
        [Description("The text inside the shape.")] string? text = null,
        [Description("Width in pixels (8-20000). Default depends on the kind, about 160.")] double? width = null,
        [Description("Height in pixels (8-20000). Default depends on the kind, about 80. Shapes grow taller to fit their text.")] double? height = null,
        [Description("Colour: one of " + Colors + ". Default sky.")] string? color = null,
        CancellationToken cancellationToken = default) =>
        RunAsync("add_shape", Args(("kind", kind), ("x", x), ("y", y), ("text", text), ("width", width), ("height", height), ("color", color)), cancellationToken);

    [McpServerTool(Name = "add_sticky_note", Destructive = false), Description("Adds a sticky note. Returns its id.")]
    public Task<CallToolResult> AddStickyNote(
        [Description("Left edge, in board pixels.")] double x,
        [Description("Top edge, in board pixels.")] double y,
        [Description("The note's text.")] string text,
        [Description("One of: " + StickyColors + ". Default butter.")] string? color = null,
        [Description("Side length in pixels: 120 (small), 200 (medium) or 280 (large). Default 200.")] double? size = null,
        CancellationToken cancellationToken = default) =>
        RunAsync("add_sticky_note", Args(("x", x), ("y", y), ("text", text), ("color", color), ("size", size)), cancellationToken);

    [McpServerTool(Name = "add_connector", Destructive = false), Description("Connects two shapes, notes or mind map topics with an arrow that follows them when they move. To link topics (a cross-link outside the map's hierarchy, drawn dashed and curved by default) pass the mind map's id as sourceId or targetId together with sourceTopicId or targetTopicId. Returns the connector's id.")]
    public Task<CallToolResult> AddConnector(
        [Description("Id of the item the connector starts at. For a mind map topic: the mind map's id.")] string sourceId,
        [Description("Id of the item the connector ends at. For a mind map topic: the mind map's id.")] string targetId,
        [Description("A label shown on the connector, for example 'yes' or 'no'.")] string? text = null,
        [Description("straight, curved or elbow. Default: elbow next to flowchart shapes, otherwise straight.")] string? routing = null,
        [Description("Marker at the start: none, arrow, triangle, circle or diamond. Default none.")] string? startMarker = null,
        [Description("Marker at the end: none, arrow, triangle, circle or diamond. Default arrow.")] string? endMarker = null,
        [Description("solid, dashed or dotted.")] string? lineStyle = null,
        [Description("When sourceId is a mind map: the id of the topic the connector starts at.")] string? sourceTopicId = null,
        [Description("When targetId is a mind map: the id of the topic the connector ends at.")] string? targetTopicId = null,
        CancellationToken cancellationToken = default) =>
        RunAsync("add_connector", Args(("sourceId", sourceId), ("targetId", targetId), ("text", text), ("routing", routing), ("startMarker", startMarker), ("endMarker", endMarker), ("lineStyle", lineStyle), ("sourceTopicId", sourceTopicId), ("targetTopicId", targetTopicId)), cancellationToken);

    [McpServerTool(Name = "update_item", Destructive = false, Idempotent = true), Description("Changes an existing shape, note or connector. Only the properties you pass change.")]
    public Task<CallToolResult> UpdateItem(
        [Description("The item's id.")] string id,
        [Description("New text (for a connector: its label; an empty string removes the label).")] string? text = null,
        [Description("New left edge.")] double? x = null,
        [Description("New top edge.")] double? y = null,
        [Description("New width (shapes and notes).")] double? width = null,
        [Description("New height (shapes and notes).")] double? height = null,
        [Description("New colour: a shape colour (" + Colors + ") or a note colour (" + StickyColors + ").")] string? color = null,
        [Description("New shape kind (shapes only): " + ShapeKinds + ".")] string? kind = null,
        CancellationToken cancellationToken = default) =>
        RunAsync("update_item", Args(("id", id), ("text", text), ("x", x), ("y", y), ("width", width), ("height", height), ("color", color), ("kind", kind)), cancellationToken);

    [McpServerTool(Name = "delete_items", Destructive = true), Description("Deletes items by id. Connectors attached to a deleted item are deleted too. The person can undo this.")]
    public Task<CallToolResult> DeleteItems(
        [Description("Ids of the items to delete.")] string[] ids,
        CancellationToken cancellationToken = default) =>
        RunAsync("delete_items", new JsonObject { ["ids"] = new JsonArray([.. ids.Select(i => (JsonNode?)JsonValue.Create(i))]) }, cancellationToken);

    [McpServerTool(Name = "add_mind_map", Destructive = false), Description("Creates a mind map with a central topic. Returns the map id and the root topic id; add branches with add_topic.")]
    public Task<CallToolResult> AddMindMap(
        [Description("Text of the central topic.")] string text,
        [Description("Horizontal centre of the map, in board pixels.")] double x,
        [Description("Vertical centre of the map, in board pixels.")] double y,
        [Description("balanced (default), balancedVertical (branches above and below), right or down.")] string? layout = null,
        CancellationToken cancellationToken = default) =>
        RunAsync("add_mind_map", Args(("text", text), ("x", x), ("y", y), ("layout", layout)), cancellationToken);

    [McpServerTool(Name = "add_topic", Destructive = false), Description("Adds a topic under another topic of a mind map. Positions are computed by the map. Returns the new topic id.")]
    public Task<CallToolResult> AddTopic(
        [Description("The mind map's id.")] string mapId,
        [Description("The parent topic's id (the root topic id for a first-level branch).")] string parentId,
        [Description("The topic's text.")] string text,
        CancellationToken cancellationToken = default) =>
        RunAsync("add_topic", Args(("mapId", mapId), ("parentId", parentId), ("text", text)), cancellationToken);

    [McpServerTool(Name = "update_topic", Destructive = false, Idempotent = true), Description("Changes the text of a mind map topic.")]
    public Task<CallToolResult> UpdateTopic(
        [Description("The mind map's id.")] string mapId,
        [Description("The topic's id.")] string topicId,
        [Description("The new text.")] string text,
        CancellationToken cancellationToken = default) =>
        RunAsync("update_topic", Args(("mapId", mapId), ("topicId", topicId), ("text", text)), cancellationToken);

    [McpServerTool(Name = "remove_topic", Destructive = true), Description("Removes a topic and its sub-topics from a mind map. The root topic cannot be removed.")]
    public Task<CallToolResult> RemoveTopic(
        [Description("The mind map's id.")] string mapId,
        [Description("The topic's id.")] string topicId,
        CancellationToken cancellationToken = default) =>
        RunAsync("remove_topic", Args(("mapId", mapId), ("topicId", topicId)), cancellationToken);

    [McpServerTool(Name = "tidy_layout", Destructive = false), Description("Arranges connected shapes into a tidy top-down or left-to-right layout. Use it after building a flowchart; it moves shapes only.")]
    public Task<CallToolResult> TidyLayout(
        [Description("Ids of the shapes to arrange. Default: every shape on the board.")] string[]? ids = null,
        [Description("DOWN (default) or RIGHT.")] string? direction = null,
        CancellationToken cancellationToken = default)
    {
        var args = Args(("direction", direction));
        if (ids is not null)
        {
            args["ids"] = new JsonArray([.. ids.Select(i => (JsonNode?)JsonValue.Create(i))]);
        }

        return RunAsync("tidy_layout", args, cancellationToken);
    }

    [McpServerTool(Name = "undo", Destructive = false), Description("Undoes the last change on the board (whoever made it).")]
    public Task<CallToolResult> Undo(CancellationToken cancellationToken) => RunAsync("undo", new JsonObject(), cancellationToken);

    [McpServerTool(Name = "redo", Destructive = false), Description("Redoes the change that was just undone.")]
    public Task<CallToolResult> Redo(CancellationToken cancellationToken) => RunAsync("redo", new JsonObject(), cancellationToken);

    [McpServerTool(Name = "render_board", ReadOnly = true), Description("Returns a PNG picture of the whole board so you can check the result (overlaps, spacing, readability).")]
    public Task<CallToolResult> RenderBoard(
        [Description("Longest side of the picture in pixels, 64-16384. Default 1600.")] int? maxSide = null,
        CancellationToken cancellationToken = default) =>
        RunAsync("render_board", Args(("maxSide", maxSide)), cancellationToken);

    internal static JsonObject Args(params (string Name, object? Value)[] values)
    {
        var args = new JsonObject();
        foreach (var (name, value) in values)
        {
            if (value is null)
            {
                continue;
            }

            args[name] = value switch
            {
                string s => JsonValue.Create(s),
                double d => JsonValue.Create(d),
                int i => JsonValue.Create(i),
                _ => JsonSerializer.SerializeToNode(value),
            };
        }

        return args;
    }

    private async Task<CallToolResult> RunAsync(string tool, JsonObject args, CancellationToken cancellationToken)
    {
        AgentResponse response;
        try
        {
            response = await gateway.SendAsync(new AgentRequest(tool, args.ToJsonString()), cancellationToken).ConfigureAwait(false);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or TimeoutException)
        {
            response = AgentResponse.Failure("VisualThinker could not be reached. Start the app, then try again.");
        }

        return ToResult(response);
    }

    internal static CallToolResult ToResult(AgentResponse response)
    {
        if (!response.Ok)
        {
            return new CallToolResult { IsError = true, Content = [new TextContentBlock { Text = response.Error ?? "The command failed." }] };
        }

        var content = new List<ContentBlock> { new TextContentBlock { Text = response.Json ?? "{}" } };
        if (response.PngBase64 is not null)
        {
            content.Add(ImageContentBlock.FromBytes(Convert.FromBase64String(response.PngBase64), "image/png"));
        }

        return new CallToolResult { Content = content };
    }
}
