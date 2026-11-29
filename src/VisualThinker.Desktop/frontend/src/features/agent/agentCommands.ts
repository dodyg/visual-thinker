// Drawing commands for agents (MCP). The MCP server process forwards each tool call to the host, which publishes it to
// this page; the page runs it against the board store, so every edit is undoable and autosaved like a person's edit
// (principle P-5). Expected failures throw `AgentCommandError`; its message goes back to the agent verbatim.
import { getMeasurer } from "@/canvas/measurer";
import { buildSvg } from "@/features/export/exportActions";
import { defaultExportOptions } from "@/features/export/exportOptions";
import { HUE_ORDER, STICKY_TABLE } from "@/features/color/palette";
import { getElk } from "@/features/flowchart/elkWorker";
import { computeTidy, tidyTargets, type TidyDirection } from "@/features/flowchart/tidy";
import { addChild } from "@/features/mindmap/model";
import { DEFAULT_SIZES, defaultShapeStyleFor } from "@/model/defaults";
import { newId } from "@/model/ids";
import type {
  ConnectorItem,
  DocState,
  Hue,
  Id,
  Item,
  Label,
  MindMapItem,
  ShapeItem,
  ShapeKind,
  StickyColor,
  StickyItem,
} from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { addConnector, setConnectorLabel, type ConnectorStyle } from "@/store/actions/connectors";
import { deleteItems, growShapes } from "@/store/actions/items";
import { addMindMap, removeTopic, setMapLayout, setTopicLabel, updateMap } from "@/store/actions/mindmap";
import { setShapeKind } from "@/store/actions/styles";
import { useUiStore } from "@/store/uiStore";

export class AgentCommandError extends Error {}

type Args = Record<string, unknown>;

const SHAPE_KINDS = Object.keys(DEFAULT_SIZES) as ShapeKind[];
const STICKY_COLORS = Object.keys(STICKY_TABLE) as StickyColor[];
const MARKERS = ["none", "arrow", "triangle", "circle", "diamond"] as const;
const ROUTINGS = ["straight", "curved", "elbow"] as const;
const LINE_STYLES = ["solid", "dashed", "dotted"] as const;
const LAYOUTS = ["balanced", "balancedVertical", "right", "down"] as const;
const MAX_TEXT = 2000;

// ---- argument helpers ------------------------------------------------------------------------------------------

const fail = (message: string): never => {
  throw new AgentCommandError(message);
};

function str(args: Args, name: string, required: true): string;
function str(args: Args, name: string, required?: false): string | undefined;
function str(args: Args, name: string, required = false): string | undefined {
  const v = args[name];
  if (v === undefined || v === null) return required ? fail(`"${name}" is required.`) : undefined;
  if (typeof v !== "string") return fail(`"${name}" must be a string.`);
  if (v.length > MAX_TEXT) return fail(`"${name}" is longer than ${MAX_TEXT} characters.`);
  return v;
}

function num(args: Args, name: string, required: true, min?: number, max?: number): number;
function num(args: Args, name: string, required?: false, min?: number, max?: number): number | undefined;
function num(args: Args, name: string, required = false, min = -1e6, max = 1e6): number | undefined {
  const v = args[name];
  if (v === undefined || v === null) return required ? fail(`"${name}" is required.`) : undefined;
  if (typeof v !== "number" || !Number.isFinite(v)) return fail(`"${name}" must be a number.`);
  if (v < min || v > max) return fail(`"${name}" must be between ${min} and ${max}.`);
  return v;
}

function oneOf<T extends string>(args: Args, name: string, allowed: readonly T[]): T | undefined {
  const v = str(args, name);
  if (v === undefined) return undefined;
  return (allowed as readonly string[]).includes(v) ? (v as T) : fail(`"${name}" must be one of: ${allowed.join(", ")}.`);
}

function idList(args: Args, name: string): Id[] | undefined {
  const v = args[name];
  if (v === undefined || v === null) return undefined;
  if (!Array.isArray(v) || v.some((i) => typeof i !== "string")) return fail(`"${name}" must be a list of ids.`);
  if (v.length > 1000) return fail(`"${name}" has too many ids.`);
  return v as Id[];
}

const toLabel = (text: string): Label => (text === "" ? [] : [{ t: text }]);
const textOf = (label: Label): string => label.map((r) => r.t).join("");
const doc = (): DocState => useBoardStore.getState().doc;

function item(id: string): Item {
  return doc().items[id] ?? fail(`No item with id "${id}". Call get_board to see the current ids.`);
}

function mapOf(id: string): MindMapItem {
  const it = item(id);
  return it.type === "mindmap" ? it : fail(`Item "${id}" is not a mind map.`);
}

const hueOf = (args: Args, name = "color"): Hue | undefined => oneOf(args, name, HUE_ORDER);

/** Runs `fn` as one undo step (unless a person's gesture is already in progress, which it then joins). */
function inOneStep<T>(fn: () => T): T {
  const own = !useBoardStore.getState().gestureBase;
  if (own) useBoardStore.getState().beginGesture();
  try {
    return fn();
  } finally {
    if (own) useBoardStore.getState().endGesture("Agent edit");
  }
}

// ---- commands --------------------------------------------------------------------------------------------------

function summarize(it: Item): Record<string, unknown> {
  switch (it.type) {
    case "shape":
      return { id: it.id, type: "shape", kind: it.kind, x: it.x, y: it.y, w: it.w, h: it.h, text: textOf(it.label), fill: it.style.fill, ...(it.locked ? { locked: true } : {}) };
    case "sticky":
      return { id: it.id, type: "sticky", x: it.x, y: it.y, w: it.w, h: it.h, text: textOf(it.label), color: it.color, ...(it.locked ? { locked: true } : {}) };
    case "image":
      return { id: it.id, type: "image", x: it.x, y: it.y, w: it.w, h: it.h };
    case "connector":
      return { id: it.id, type: "connector", sourceId: it.source.itemId, targetId: it.target.itemId, ...(it.source.topicId ? { sourceTopicId: it.source.topicId } : {}), ...(it.target.topicId ? { targetTopicId: it.target.topicId } : {}), routing: it.routing, ...(it.label ? { text: textOf(it.label.text) } : {}) };
    case "mindmap":
      return {
        id: it.id,
        type: "mindmap",
        x: it.x,
        y: it.y,
        layout: it.layout,
        rootId: it.rootId,
        topics: Object.values(it.topics).map((t) => ({ id: t.id, parentId: t.parentId, text: textOf(t.label) })),
      };
  }
}

function getBoard(): unknown {
  const { items, order } = doc();
  const list = order.flatMap((id) => (items[id] ? [summarize(items[id])] : []));
  return { count: list.length, items: list };
}

const ITEM_TYPES = ["shape", "sticky", "image", "connector", "mindmap"] as const;

/** Every piece of text an item carries (a mind map: all its topics), for searching. */
function textsOf(it: Item): string[] {
  switch (it.type) {
    case "shape":
    case "sticky":
      return [textOf(it.label)];
    case "connector":
      return it.label ? [textOf(it.label.text)] : [];
    case "mindmap":
      return Object.values(it.topics).map((t) => textOf(t.label));
    case "image":
      return [];
  }
}

/** The connectors that start or end at an item, with the item at their other end. */
function connectionsOf(id: Id): Record<string, unknown>[] {
  const { items, order } = doc();
  const out: Record<string, unknown>[] = [];
  for (const cid of order) {
    const c = items[cid];
    if (c?.type !== "connector") continue;
    const outgoing = c.source.itemId === id;
    if (!outgoing && c.target.itemId !== id) continue;
    const own = outgoing ? c.source : c.target;
    const other = outgoing ? c.target : c.source;
    out.push({
      connectorId: cid,
      direction: outgoing ? "out" : "in",
      otherId: other.itemId,
      ...(own.topicId ? { topicId: own.topicId } : {}),
      ...(other.topicId ? { otherTopicId: other.topicId } : {}),
      ...(c.label ? { text: textOf(c.label.text) } : {}),
    });
  }
  return out;
}

function listItems(args: Args): unknown {
  const type = oneOf(args, "type", ITEM_TYPES);
  const needle = str(args, "textContains")?.toLowerCase();
  const linked = str(args, "connectedTo");
  const limit = Math.round(num(args, "limit", false, 1, 500) ?? 100);
  const offset = Math.round(num(args, "offset", false, 0, 1e6) ?? 0);
  if (linked !== undefined) item(linked);
  const neighbours =
    linked === undefined ? null : new Set(connectionsOf(linked).flatMap((c) => [c.otherId as string, c.connectorId as string]));

  const { items, order } = doc();
  const hits = order.flatMap((id) => {
    const it = items[id];
    if (!it || (type && it.type !== type)) return [];
    if (neighbours && !neighbours.has(id)) return [];
    if (needle !== undefined && !textsOf(it).some((t) => t.toLowerCase().includes(needle))) return [];
    return [it];
  });
  const page = hits.slice(offset, offset + limit).map(summarize);
  return { total: hits.length, offset, count: page.length, items: page };
}

function getItem(args: Args): unknown {
  const id = str(args, "id", true);
  return { ...summarize(item(id)), connections: connectionsOf(id) };
}

function getSelection(): unknown {
  const { selection, topic } = useUiStore.getState();
  const { items, order } = doc();
  const chosen = order.flatMap((id) => (selection.has(id) && items[id] ? [summarize(items[id])] : []));
  const owner = topic ? items[topic.mapId] : undefined;
  const picked = topic && owner?.type === "mindmap" ? owner.topics[topic.topicId] : undefined;
  return {
    count: chosen.length,
    items: chosen,
    topic: topic && picked ? { mapId: topic.mapId, topicId: topic.topicId, text: textOf(picked.label) } : null,
  };
}

function addShape(args: Args): unknown {
  const kind = oneOf(args, "kind", SHAPE_KINDS) ?? fail('"kind" is required.');
  const x = num(args, "x", true);
  const y = num(args, "y", true);
  const size = DEFAULT_SIZES[kind];
  const id = newId();
  const shape: ShapeItem = {
    id,
    type: "shape",
    kind,
    x: Math.round(x),
    y: Math.round(y),
    w: Math.round(num(args, "width", false, 8, 20000) ?? size.w),
    h: Math.round(num(args, "height", false, 8, 20000) ?? size.h),
    style: defaultShapeStyleFor(kind, hueOf(args) ?? "sky"),
    label: toLabel(str(args, "text") ?? ""),
    autoGrow: true,
  };
  useBoardStore.getState().apply("Add shape", (d) => {
    d.items[id] = shape;
    d.order.push(id);
    growShapes(d, [id], getMeasurer());
  });
  return { id };
}

function addStickyNote(args: Args): unknown {
  const size = Math.round(num(args, "size", false, 80, 600) ?? 200);
  const id = newId();
  const note: StickyItem = {
    id,
    type: "sticky",
    x: Math.round(num(args, "x", true)),
    y: Math.round(num(args, "y", true)),
    w: size,
    h: size,
    color: oneOf(args, "color", STICKY_COLORS) ?? "butter",
    label: toLabel(str(args, "text", true)),
    font: "inter",
  };
  useBoardStore.getState().apply("Add note", (d) => {
    d.items[id] = note;
    d.order.push(id);
  });
  return { id };
}

function addConnectorCommand(args: Args): unknown {
  const sourceId = str(args, "sourceId", true);
  const targetId = str(args, "targetId", true);
  const sourceTopicId = str(args, "sourceTopicId");
  const targetTopicId = str(args, "targetTopicId");
  // An end on a topic names the mind map and the topic; the map alone cannot be connected.
  const checkEnd = (id: string, topicId: string | undefined, which: string) => {
    const it = item(id);
    if (topicId === undefined) {
      if (it.type === "mindmap") fail(`${which}Id "${id}" is a mind map: pass ${which}TopicId to connect one of its topics.`);
    } else if (it.type !== "mindmap") fail(`${which}TopicId needs ${which}Id to be a mind map.`);
    else if (!it.topics[topicId]) fail(`The map has no topic "${topicId}".`);
  };
  checkEnd(sourceId, sourceTopicId, "source");
  checkEnd(targetId, targetTopicId, "target");
  const style: ConnectorStyle = {};
  const routing = oneOf(args, "routing", ROUTINGS);
  const start = oneOf(args, "startMarker", MARKERS);
  const end = oneOf(args, "endMarker", MARKERS);
  const line = oneOf(args, "lineStyle", LINE_STYLES);
  if (routing) style.routing = routing;
  if (start) style.start = start;
  if (end) style.end = end;
  if (line) style.strokeStyle = line;
  const text = str(args, "text");
  return inOneStep(() => {
    const id = addConnector(
      sourceTopicId ? { itemId: sourceId, topicId: sourceTopicId } : { itemId: sourceId },
      targetTopicId ? { itemId: targetId, topicId: targetTopicId } : { itemId: targetId },
      style,
    );
    if (!id) return fail("A connector needs two different shapes, notes, images or topics.");
    if (text) setConnectorLabel(id, toLabel(text));
    return { id };
  });
}

function updateItem(args: Args): unknown {
  const id = str(args, "id", true);
  const target = item(id);
  if (target.type !== "connector" && target.locked) fail(`Item "${id}" is locked.`);
  const text = str(args, "text");
  const x = num(args, "x");
  const y = num(args, "y");
  const w = num(args, "width", false, 8, 20000);
  const h = num(args, "height", false, 8, 20000);
  const kind = oneOf(args, "kind", SHAPE_KINDS);

  if (target.type === "mindmap") {
    if (text !== undefined || w !== undefined || h !== undefined || kind || args.color) {
      fail("A mind map only moves (x, y). Use update_topic to change a topic's text.");
    }
  }
  if (kind && target.type !== "shape") fail('"kind" only applies to shapes.');
  if (target.type === "connector" && (x !== undefined || y !== undefined || w !== undefined || h !== undefined)) {
    fail("A connector has no position or size; it follows the items it joins.");
  }

  // Validate the colour for the item's type before changing anything.
  let hue: Hue | undefined;
  let sticky: StickyColor | undefined;
  if (args.color !== undefined) {
    if (target.type === "sticky") sticky = oneOf(args, "color", STICKY_COLORS);
    else if (target.type === "shape" || target.type === "connector") hue = hueOf(args);
    else if (target.type !== "mindmap") fail(`Items of type ${target.type} have no colour.`);
  }

  inOneStep(() => {
    if (kind) setShapeKind([id], kind);
    useBoardStore.getState().apply("Edit item", (d) => {
      const it = d.items[id];
      if (!it) return;
      if (it.type !== "connector") {
        if (x !== undefined) it.x = Math.round(x);
        if (y !== undefined) it.y = Math.round(y);
      }
      if (it.type === "shape" || it.type === "sticky" || it.type === "image") {
        if (w !== undefined) it.w = Math.round(w);
        if (h !== undefined) it.h = Math.round(h);
      }
      if (it.type === "shape") {
        if (text !== undefined) it.label = toLabel(text);
        if (hue && it.kind !== "text") {
          it.style.fill = `${hue}.soft`;
          it.style.stroke = `${hue}.strong`;
          delete it.style.text.color;
        }
        growShapes(d, [id], getMeasurer());
      } else if (it.type === "sticky") {
        if (text !== undefined) it.label = toLabel(text);
        if (sticky) it.color = sticky;
      }
    });
    if (target.type === "connector") {
      const patch = useBoardStore.getState();
      if (text !== undefined) {
        patch.apply("Edit label", (d) => {
          const c = d.items[id] as ConnectorItem | undefined;
          if (c?.type !== "connector") return;
          if (text === "") delete c.label;
          else c.label = { text: toLabel(text), t: c.label?.t ?? 0.5 };
        });
      }
      if (hue) {
        patch.apply("Change connector", (d) => {
          const c = d.items[id] as ConnectorItem | undefined;
          if (c?.type === "connector") c.stroke = `${hue}.strong`;
        });
      }
    }
  });
  return { id };
}

function deleteItemsCommand(args: Args): unknown {
  const ids = idList(args, "ids") ?? fail('"ids" is required.');
  const { items } = doc();
  const missing = ids.filter((i) => !items[i]);
  const locked = ids.filter((i) => {
    const it = items[i];
    return it && it.type !== "connector" && it.locked;
  });
  const deletable = ids.filter((i) => items[i] && !locked.includes(i));
  deleteItems(deletable);
  return { deleted: deletable.length, missing, locked };
}

function addMindMapCommand(args: Args): unknown {
  const text = str(args, "text", true);
  const x = num(args, "x", true);
  const y = num(args, "y", true);
  const layout = oneOf(args, "layout", LAYOUTS);
  return inOneStep(() => {
    const made = addMindMap(x, y, text);
    if (layout && layout !== "balanced") setMapLayout(made.mapId, layout);
    return made;
  });
}

function addTopic(args: Args): unknown {
  const mapId = str(args, "mapId", true);
  const parentId = str(args, "parentId", true);
  const text = str(args, "text", true);
  const map = mapOf(mapId);
  if (!map.topics[parentId]) fail(`The map has no topic "${parentId}".`);
  let topicId = "";
  updateMap(mapId, "Add topic", (m) => {
    const made = addChild(m, parentId);
    if (!made) return null;
    const [next, id] = made;
    topicId = id;
    const topic = next.topics[id]!;
    return { ...next, topics: { ...next.topics, [id]: { ...topic, label: toLabel(text) } } };
  });
  return topicId ? { topicId } : fail("The topic could not be added.");
}

function updateTopic(args: Args): unknown {
  const mapId = str(args, "mapId", true);
  const topicId = str(args, "topicId", true);
  const text = str(args, "text", true);
  if (!mapOf(mapId).topics[topicId]) fail(`The map has no topic "${topicId}".`);
  setTopicLabel(mapId, topicId, toLabel(text));
  return { topicId };
}

function removeTopicCommand(args: Args): unknown {
  const mapId = str(args, "mapId", true);
  const topicId = str(args, "topicId", true);
  const map = mapOf(mapId);
  const topic = map.topics[topicId] ?? fail(`The map has no topic "${topicId}".`);
  if (topic.parentId === null) fail("The root topic cannot be removed. Use delete_items to remove the whole map.");
  removeTopic(mapId, topicId);
  return { topicId };
}

async function tidyLayout(args: Args): Promise<unknown> {
  const direction = (oneOf(args, "direction", ["DOWN", "RIGHT"] as const) ?? "DOWN") satisfies TidyDirection;
  const state = doc();
  const requested = idList(args, "ids") ?? state.order.filter((id) => state.items[id]?.type === "shape");
  for (const id of requested) item(id);
  const ids = tidyTargets(state, requested).filter((id) => {
    const it = state.items[id];
    return it?.type === "shape" && !it.locked;
  });
  if (ids.length < 2) return fail("Tidy layout needs at least two unlocked shapes.");
  const positions = await computeTidy(getElk(), state, ids, direction);
  useBoardStore.getState().apply("Tidy up", (d) => {
    for (const [id, p] of Object.entries(positions)) {
      const it = d.items[id];
      if (it?.type === "shape" && !it.locked) {
        it.x = p.x;
        it.y = p.y;
      }
    }
  });
  return { moved: ids.length };
}

function undo(): unknown {
  const s = useBoardStore.getState();
  if (s.past.length === 0 || s.gestureBase) return fail("Nothing to undo.");
  s.undo();
  return { ok: true };
}

function redo(): unknown {
  const s = useBoardStore.getState();
  if (s.future.length === 0 || s.gestureBase) return fail("Nothing to redo.");
  s.redo();
  return { ok: true };
}

/** The whole board as an SVG; the host rasterizes it (the page never sends pixels). */
function renderBoard(): unknown {
  const built = buildSvg({ ...defaultExportOptions(false, useUiStore.getState().theme), scale: 1, scope: "board" });
  if (!built) return { empty: true };
  return { svg: built.svg, width: built.width, height: built.height, background: built.background };
}

const COMMANDS: Record<string, (args: Args) => unknown> = {
  get_board: getBoard,
  list_items: listItems,
  get_item: getItem,
  get_selection: getSelection,
  add_shape: addShape,
  add_sticky_note: addStickyNote,
  add_connector: addConnectorCommand,
  update_item: updateItem,
  delete_items: deleteItemsCommand,
  add_mind_map: addMindMapCommand,
  add_topic: addTopic,
  update_topic: updateTopic,
  remove_topic: removeTopicCommand,
  tidy_layout: tidyLayout,
  undo,
  redo,
  render_board: renderBoard,
};

/** The command names the page understands (the MCP server's tools map one to one). */
export const AGENT_COMMAND_NAMES: readonly string[] = Object.keys(COMMANDS);

/** Runs one command. Throws `AgentCommandError` for a request an agent can fix; the result is JSON-serializable. */
export async function runAgentCommand(tool: string, args: unknown): Promise<unknown> {
  const run = Object.hasOwn(COMMANDS, tool) ? COMMANDS[tool] : undefined;
  if (!run) return fail(`Unknown command "${tool}".`);
  if (!useUiStore.getState().boardId) return fail("The board is still loading. Try again in a moment.");
  if (typeof args !== "object" || args === null || Array.isArray(args)) return fail("The arguments must be an object.");
  return await run(args as Args);
}
