import ELK from "elkjs/lib/elk.bundled.js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import type { Measurer } from "@/geometry/text";
import { emptyDocState } from "@/model/defaults";
import type { ConnectorItem, MindMapItem, ShapeItem, StickyItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { AGENT_COMMAND_NAMES, AgentCommandError, runAgentCommand } from "./agentCommands";

const elk = new ELK();
// The app uses the Web Worker; tests use the in-process build.
vi.mock("@/features/flowchart/elkWorker", () => ({ getElk: () => elk }));

const fake: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };
const doc = () => useBoardStore.getState().doc;
const run = (tool: string, args: unknown = {}) => runAgentCommand(tool, args);
const idOf = (r: unknown) => (r as { id: string }).id;

beforeEach(() => {
  setMeasurerForTests(fake);
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({ boardId: "b1", selection: new Set(), editing: null });
});

describe("runAgentCommand", () => {
  test("refuses an unknown command, a non-object argument and a board that is not loaded", async () => {
    await expect(run("nope")).rejects.toBeInstanceOf(AgentCommandError);
    await expect(run("get_board", [])).rejects.toThrow("must be an object");
    useUiStore.setState({ boardId: null });
    await expect(run("get_board")).rejects.toThrow("still loading");
  });

  test("does not treat Object.prototype members as commands", async () => {
    await expect(run("toString")).rejects.toThrow("Unknown command");
  });

  test("the command names match the MCP tools", () => {
    expect([...AGENT_COMMAND_NAMES].sort()).toEqual(
      [
        "add_connector", "add_mind_map", "add_shape", "add_sticky_note", "add_topic", "delete_items", "get_board",
        "get_item", "get_selection", "list_items", "redo", "remove_topic", "render_board", "tidy_layout", "undo", "update_item", "update_topic",
      ].sort(),
    );
  });
});

describe("add_shape", () => {
  test("adds a labelled shape at the given top-left corner, with the kind's default size", async () => {
    const id = idOf(await run("add_shape", { kind: "diamond", x: 40, y: 50, text: "Ok?", color: "tangerine" }));
    expect(doc().items[id]).toMatchObject({ type: "shape", kind: "diamond", x: 40, y: 50, w: 140, label: [{ t: "Ok?" }] });
    expect((doc().items[id] as ShapeItem).style.fill).toBe("tangerine.soft");
    expect(doc().order).toEqual([id]);
  });

  test("rejects a bad kind, a missing position and an out-of-range size", async () => {
    await expect(run("add_shape", { kind: "blob", x: 0, y: 0 })).rejects.toThrow("one of");
    await expect(run("add_shape", { kind: "circle", y: 0 })).rejects.toThrow('"x" is required');
    await expect(run("add_shape", { kind: "circle", x: 0, y: 0, width: 5 })).rejects.toThrow('"width"');
    await expect(run("add_shape", { kind: "circle", x: Number.NaN, y: 0 })).rejects.toThrow('"x" must be a number');
    expect(doc().order).toEqual([]);
  });

  test("is one undo step", async () => {
    await run("add_shape", { kind: "rectangle", x: 0, y: 0 });
    await run("undo");
    expect(doc().order).toEqual([]);
    await run("redo");
    expect(doc().order).toHaveLength(1);
    await expect(run("redo")).rejects.toThrow("Nothing to redo");
  });
});

describe("add_sticky_note", () => {
  test("adds a square note", async () => {
    const id = idOf(await run("add_sticky_note", { x: 10, y: 20, text: "Idea", color: "mint", size: 120 }));
    expect(doc().items[id]).toMatchObject({ type: "sticky", x: 10, y: 20, w: 120, h: 120, color: "mint" });
    expect((doc().items[id] as StickyItem).label).toEqual([{ t: "Idea" }]);
  });
});

describe("add_connector", () => {
  const two = async () => {
    const a = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 0 }));
    const b = idOf(await run("add_shape", { kind: "rectangle", x: 300, y: 0 }));
    return [a, b] as const;
  };

  test("connects two shapes with a label, as one undo step", async () => {
    const [a, b] = await two();
    const id = idOf(await run("add_connector", { sourceId: a, targetId: b, text: "yes", endMarker: "triangle" }));
    const c = doc().items[id] as ConnectorItem;
    expect(c).toMatchObject({ source: { itemId: a }, target: { itemId: b }, end: "triangle" });
    expect(c.label?.text).toEqual([{ t: "yes" }]);
    await run("undo");
    expect(doc().items[id]).toBeUndefined();
  });

  test("explains what is wrong", async () => {
    const [a] = await two();
    await expect(run("add_connector", { sourceId: a, targetId: "missing" })).rejects.toThrow('No item with id "missing"');
    await expect(run("add_connector", { sourceId: a, targetId: a })).rejects.toThrow("two different");
    await expect(run("add_connector", { sourceId: a, targetId: a, routing: "zigzag" })).rejects.toThrow("one of");
  });
});

describe("add_connector between topics", () => {
  const plan = async () => {
    const made = (await run("add_mind_map", { text: "Plan", x: 0, y: 0 })) as { mapId: string; rootId: string };
    const a = (await run("add_topic", { mapId: made.mapId, parentId: made.rootId, text: "A" })) as { topicId: string };
    const b = (await run("add_topic", { mapId: made.mapId, parentId: made.rootId, text: "B" })) as { topicId: string };
    return { map: made.mapId, a: a.topicId, b: b.topicId };
  };

  test("links two topics as a dashed cross-link and get_board reports the topics", async () => {
    const { map, a, b } = await plan();
    const id = idOf(await run("add_connector", { sourceId: map, sourceTopicId: a, targetId: map, targetTopicId: b }));
    expect(doc().items[id]).toMatchObject({
      source: { itemId: map, topicId: a },
      target: { itemId: map, topicId: b },
      strokeStyle: "dashed",
    });
    const board = JSON.stringify(await run("get_board"));
    expect(board).toContain(`"sourceTopicId":"${a}"`);
  });

  test("links a topic to a shape", async () => {
    const { map, a } = await plan();
    const s = idOf(await run("add_shape", { kind: "rectangle", x: 500, y: 0 }));
    const id = idOf(await run("add_connector", { sourceId: map, sourceTopicId: a, targetId: s }));
    expect(doc().items[id]).toMatchObject({ source: { itemId: map, topicId: a }, target: { itemId: s } });
  });

  test("explains what is wrong", async () => {
    const { map, a } = await plan();
    const s = idOf(await run("add_shape", { kind: "rectangle", x: 500, y: 0 }));
    await expect(run("add_connector", { sourceId: map, targetId: s })).rejects.toThrow("pass sourceTopicId");
    await expect(run("add_connector", { sourceId: s, sourceTopicId: a, targetId: map, targetTopicId: a })).rejects.toThrow(
      "needs sourceId to be a mind map",
    );
    await expect(run("add_connector", { sourceId: map, sourceTopicId: "nope", targetId: s })).rejects.toThrow("no topic");
    await expect(
      run("add_connector", { sourceId: map, sourceTopicId: a, targetId: map, targetTopicId: a }),
    ).rejects.toThrow("two different");
  });
});

describe("update_item", () => {
  test("changes text, position, size and colour of a shape", async () => {
    const id = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 0 }));
    await run("update_item", { id, text: "Hi", x: 8, y: 16, width: 200, height: 100, color: "teal" });
    expect(doc().items[id]).toMatchObject({ x: 8, y: 16, w: 200, label: [{ t: "Hi" }] });
    expect((doc().items[id] as ShapeItem).style.stroke).toBe("teal.strong");
  });

  test("uses note colours for notes and refuses shape colours there", async () => {
    const id = idOf(await run("add_sticky_note", { x: 0, y: 0, text: "n" }));
    await run("update_item", { id, color: "lilac" });
    expect((doc().items[id] as StickyItem).color).toBe("lilac");
    await expect(run("update_item", { id, color: "teal" })).rejects.toThrow("one of");
  });

  test("sets and removes a connector label", async () => {
    const a = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 0 }));
    const b = idOf(await run("add_shape", { kind: "rectangle", x: 300, y: 0 }));
    const c = idOf(await run("add_connector", { sourceId: a, targetId: b }));
    await run("update_item", { id: c, text: "go" });
    expect((doc().items[c] as ConnectorItem).label?.text).toEqual([{ t: "go" }]);
    await run("update_item", { id: c, text: "" });
    expect((doc().items[c] as ConnectorItem).label).toBeUndefined();
    await expect(run("update_item", { id: c, x: 3 })).rejects.toThrow("no position");
  });

  test("refuses to change a locked item", async () => {
    const id = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 0 }));
    useBoardStore.getState().apply("lock", (d) => {
      (d.items[id] as ShapeItem).locked = true;
    });
    await expect(run("update_item", { id, x: 5 })).rejects.toThrow("locked");
  });
});

describe("delete_items", () => {
  test("deletes items and their connectors, reports missing and locked ids", async () => {
    const a = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 0 }));
    const b = idOf(await run("add_shape", { kind: "rectangle", x: 300, y: 0 }));
    const c = idOf(await run("add_connector", { sourceId: a, targetId: b }));
    const result = (await run("delete_items", { ids: [a, "ghost"] })) as { deleted: number; missing: string[] };
    expect(result).toMatchObject({ deleted: 1, missing: ["ghost"] });
    expect(doc().items[c]).toBeUndefined();
    expect(Object.keys(doc().items)).toEqual([b]);
  });
});

describe("mind maps", () => {
  test("builds a map with branches, renames and removes a topic", async () => {
    const made = (await run("add_mind_map", { text: "Plan", x: 0, y: 0, layout: "right" })) as { mapId: string; rootId: string };
    const { topicId } = (await run("add_topic", { mapId: made.mapId, parentId: made.rootId, text: "Goals" })) as { topicId: string };
    const map = () => doc().items[made.mapId] as MindMapItem;
    expect(map().layout).toBe("right");
    expect(map().topics[topicId]).toMatchObject({ parentId: made.rootId, label: [{ t: "Goals" }] });
    await run("update_topic", { mapId: made.mapId, topicId, text: "Aims" });
    expect(map().topics[topicId]?.label).toEqual([{ t: "Aims" }]);
    await expect(run("remove_topic", { mapId: made.mapId, topicId: made.rootId })).rejects.toThrow("root");
    await run("remove_topic", { mapId: made.mapId, topicId });
    expect(map().topics[topicId]).toBeUndefined();
  });

  test("rejects an unknown parent and a non-map id", async () => {
    const made = (await run("add_mind_map", { text: "Plan", x: 0, y: 0 })) as { mapId: string };
    await expect(run("add_topic", { mapId: made.mapId, parentId: "x", text: "t" })).rejects.toThrow("no topic");
    const s = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 0 }));
    await expect(run("add_topic", { mapId: s, parentId: "x", text: "t" })).rejects.toThrow("not a mind map");
  });
});

describe("get_board", () => {
  test("lists items in z-order with their text", async () => {
    const a = idOf(await run("add_shape", { kind: "pill", x: 1, y: 2, text: "Start" }));
    const n = idOf(await run("add_sticky_note", { x: 5, y: 6, text: "Note" }));
    const board = (await run("get_board")) as { count: number; items: { id: string; text?: string }[] };
    expect(board.count).toBe(2);
    expect(board.items.map((i) => i.id)).toEqual([a, n]);
    expect(board.items[0]?.text).toBe("Start");
  });
});

describe("read and query tools", () => {
  test("list_items filters by type, text and connection, and pages", async () => {
    const a = idOf(await run("add_shape", { kind: "pill", x: 0, y: 0, text: "Start here" }));
    const b = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 200, text: "Work" }));
    const n = idOf(await run("add_sticky_note", { x: 400, y: 0, text: "start later" }));
    const c = idOf(await run("add_connector", { sourceId: a, targetId: b, text: "go" }));
    const ids = (r: unknown) => (r as { items: { id: string }[] }).items.map((i) => i.id);

    expect(ids(await run("list_items", { type: "sticky" }))).toEqual([n]);
    expect(ids(await run("list_items", { textContains: "START" }))).toEqual([a, n]);
    expect(ids(await run("list_items", { textContains: "go" }))).toEqual([c]);
    expect(ids(await run("list_items", { connectedTo: a }))).toEqual([b, c]);
    expect(await run("list_items", { limit: 1, offset: 1 })).toMatchObject({ total: 4, offset: 1, count: 1 });
    await expect(run("list_items", { type: "blob" })).rejects.toThrow("one of");
    await expect(run("list_items", { connectedTo: "missing" })).rejects.toThrow("No item");
  });

  test("list_items searches the text of every mind map topic", async () => {
    const made = (await run("add_mind_map", { text: "Plan", x: 0, y: 0 })) as { mapId: string; rootId: string };
    await run("add_topic", { mapId: made.mapId, parentId: made.rootId, text: "Budget" });
    const found = (await run("list_items", { textContains: "budget" })) as { items: { id: string }[] };
    expect(found.items.map((i) => i.id)).toEqual([made.mapId]);
  });

  test("get_item returns the item with the connectors on it", async () => {
    const a = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 0 }));
    const b = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 200 }));
    const c = idOf(await run("add_connector", { sourceId: a, targetId: b }));
    expect(await run("get_item", { id: b })).toMatchObject({
      id: b,
      connections: [{ connectorId: c, direction: "in", otherId: a }],
    });
    await expect(run("get_item", { id: "missing" })).rejects.toThrow("No item");
  });

  test("get_selection reports the selected items and topic", async () => {
    expect(await run("get_selection")).toEqual({ count: 0, items: [], topic: null });
    const a = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 0, text: "A" }));
    await run("add_shape", { kind: "rectangle", x: 300, y: 0 });
    useUiStore.getState().setSelection([a]);
    expect(await run("get_selection")).toMatchObject({ count: 1, items: [{ id: a, text: "A" }], topic: null });
    const made = (await run("add_mind_map", { text: "Plan", x: 0, y: 0 })) as { mapId: string; rootId: string };
    useUiStore.getState().setTopic({ mapId: made.mapId, topicId: made.rootId });
    expect(await run("get_selection")).toMatchObject({ topic: { mapId: made.mapId, text: "Plan" } });
  });
});

describe("tidy_layout", () => {
  test("lays out connected shapes and needs at least two", async () => {
    await expect(run("tidy_layout")).rejects.toThrow("at least two");
    const a = idOf(await run("add_shape", { kind: "rectangle", x: 500, y: 500 }));
    const b = idOf(await run("add_shape", { kind: "rectangle", x: 0, y: 0 }));
    await run("add_connector", { sourceId: a, targetId: b });
    expect(await run("tidy_layout", { direction: "DOWN" })).toEqual({ moved: 2 });
    const ya = (doc().items[a] as ShapeItem).y;
    const yb = (doc().items[b] as ShapeItem).y;
    expect(ya).toBeLessThan(yb);
  });
});

describe("render_board", () => {
  test("says when the board is empty", async () => {
    expect(await run("render_board")).toEqual({ empty: true });
  });
});
