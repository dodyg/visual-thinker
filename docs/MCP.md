# Driving the board from an agent (MCP)

VisualThinker ships an [MCP](https://modelcontextprotocol.io) server, `VisualThinker.Mcp`, so an agent (Claude Code,
Claude Desktop, any MCP client) can draw on the board that is open in the app. It uses the official C# SDK
([modelcontextprotocol/csharp-sdk](https://github.com/modelcontextprotocol/csharp-sdk), `ModelContextProtocol` 2.4.0).

## How it works

```
agent ──stdio──▶ VisualThinker.Mcp ──named pipe──▶ running app (AgentPipeServer → AgentBroker)
                                                         │ event agent.commandRequested
                                                         ▼
                                                   the page (features/agent) edits the board store
                                                         │ rpc agent.respond
                                                         ▼
                                                   answer travels back the same way
```

- The board model lives in the page (plan principle P-1), so the host cannot edit it. The host forwards each command
  to the page; the page runs it through the normal store (`apply`), so **every tool call is one undo step**, is autosaved,
  and shows up on screen at once.
- **No network.** The MCP server talks to the app over a per-user named pipe (`visualthinker-agent-<user>`), created with
  the current-user-only access rule. Nothing listens on a port, and the app's offline rule (spec §12) is unchanged.
- The app must be running with a board shown. Otherwise tools answer "VisualThinker is not running".
- Agents never get file access: no tool opens, saves or exports to a path. The person saves as usual (autosave and
  recovery still apply).

## Connecting a client

Build once, then register the server by path.

```powershell
dotnet build src/VisualThinker.Mcp -c Release
```

```powershell
claude mcp add visual-thinker -- dotnet D:\GitHub\visual-thinker\src\VisualThinker.Mcp\bin\Release\net11.0\VisualThinker.Mcp.dll
```

The packaged app (`scripts/bundle.ps1`) ships `VisualThinker.Mcp.exe` in the same folder as `VisualThinker.Desktop.exe`; point
the client at that exe directly (no `dotnet` needed).

Any other client: a stdio server whose command is `dotnet` and whose argument is the DLL path (or the
`VisualThinker.Mcp.exe` next to it).

## Tools

Coordinates are board pixels, `(x, y)` is an item's top-left corner (a mind map's `(x, y)` is its centre).

| Tool | What it does |
| --- | --- |
| `get_board` | Lists items (ids, kinds, positions, sizes, text, connector ends, mind map topics) |
| `list_items` | Searches items by `type`, `textContains` or `connectedTo`, paged (`limit`, `offset`) → `{ total, count, items }` |
| `get_item` | One item plus the connectors on it (`connections`: direction, other end, label) |
| `get_selection` | What the user has selected: items and the selected mind map topic |
| `add_shape` | Adds a shape (`kind`, `x`, `y`, optional `text`, `width`, `height`, `color`) → `{ id }` |
| `add_sticky_note` | Adds a note (`x`, `y`, `text`, optional `color`, `size`) → `{ id }` |
| `add_connector` | Joins two items (`sourceId`, `targetId`, optional `text`, `routing`, markers, `lineStyle`) → `{ id }` |
| `update_item` | Changes text, position, size, colour or shape kind of one item |
| `delete_items` | Deletes items (and their connectors); skips locked or unknown ids and reports them |
| `add_mind_map`, `add_topic`, `update_topic`, `remove_topic` | Builds and edits a mind map; topic positions are computed |
| `tidy_layout` | Auto-layout of connected shapes (`DOWN` or `RIGHT`) |
| `undo`, `redo` | Steps through history (whoever made the change) |
| `render_board` | Returns a PNG of the whole board, rendered by the same host renderer as PNG export |

Validation errors come back as tool errors with a message an agent can act on (for example
`No item with id "x". Call get_board to see the current ids.`).

## Adding a tool

1. Add the command to `COMMANDS` in `frontend/src/features/agent/agentCommands.ts` (and a test in
   `agentCommands.test.ts`; the test that lists the command names must be updated too).
2. Add the matching method to `src/VisualThinker.Mcp/DrawingTools.cs` (`[McpServerTool]`, with `[Description]` on every
   parameter: agents read them) and a test in `tests/VisualThinker.Mcp.Tests`.
3. No change is needed in the host: it forwards any tool name; only `render_board` has host-side post-processing
   (`AgentBroker.Render`).

## Limits

- One open window (the app is single-window for now); commands run one at a time in arrival order, 30 s per command.
- A command waits for the page; a modal dialog (for example the save prompt) does not block it, but a closed or
  crashed window does (the agent gets a timeout message).
- Any process running as the same Windows user can use the pipe, like any local tool the user runs. **Tools > Allow agents to
  draw (MCP)** turns agent access off: the host then refuses every command ("Agent access is turned off…"). The choice
  is the `agentAccess` setting (default on) and survives restarts.
