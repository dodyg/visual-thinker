import { afterEach, expect, test } from "vitest";
import { defaultShapeStyle, emptyDocState } from "@/model/defaults";
import type { DocState, MindMapItem, ShapeItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { applyFilter, filterNodes, isItemHidden, NO_FILTER, type BoardFilter } from "./filter";

const shape = (id: string, text: string, extra: Partial<ShapeItem> = {}): ShapeItem => ({
  id,
  type: "shape",
  kind: "rectangle",
  x: 0,
  y: 0,
  w: 160,
  h: 80,
  autoGrow: false,
  style: defaultShapeStyle(),
  label: [{ t: text }],
  ...extra,
});

/** root -> a (icon) -> a1, and root -> b; plus a shape and a sticky. */
function board(): DocState {
  const doc = emptyDocState();
  const map: MindMapItem = {
    id: "m",
    type: "mindmap",
    x: 0,
    y: 0,
    layout: "balanced",
    rootId: "r",
    topics: {
      r: { id: "r", parentId: null, order: 0, label: [{ t: "Projects" }] },
      a: { id: "a", parentId: "r", order: 0, label: [{ t: "Alpha" }], icon: "star", color: "sky" },
      a1: { id: "a1", parentId: "a", order: 0, label: [{ t: "Deep " }, { t: "Target", b: true }] },
      b: { id: "b", parentId: "r", order: 1, label: [{ t: "Beta" }], color: "rose" },
    },
  };
  doc.items = {
    m: map,
    s: shape("s", "Target box", { symbol: "database" }),
    n: { id: "n", type: "sticky", x: 0, y: 0, w: 160, h: 160, color: "butter", font: "inter", label: [] },
  };
  doc.order = ["m", "s", "n"];
  return doc;
}

const run = (patch: Partial<BoardFilter>, doc = board()) =>
  applyFilter(doc, { ...NO_FILTER, ...patch }, new Set(filterNodes(doc).map((n) => n.key)));
const hidden = (patch: Partial<BoardFilter>) => [...run(patch).hidden].sort();

afterEach(() => {
  useUiStore.setState({ filter: NO_FILTER, filterKnown: new Set(), selection: new Set(), topic: null });
  useBoardStore.getState().load(emptyDocState());
});

test("no conditions hides nothing", () => {
  expect(hidden({ mode: "hide", text: "  " })).toEqual([]);
});

test("text filter keeps the ancestors of a matching topic as faded context", () => {
  const result = run({ text: "TARGET" });
  expect([...result.hidden].sort()).toEqual(["m:b", "n"]);
  expect([...result.context].sort()).toEqual(["m:a", "m:r"]);
});

test("hide mode is the opposite of show mode", () => {
  expect(hidden({ mode: "hide", text: "beta" })).toEqual(["m:b"]);
});

test("icon presence covers topic icons and shape symbols", () => {
  expect(hidden({ icon: "with" })).toEqual(["m:a1", "m:b", "n"]);
  // "a" has an icon but stays, faded, because "a1" below it has none.
  expect(hidden({ icon: "without" })).toEqual(["s"]);
  expect([...run({ icon: "without" }).context]).toEqual(["m:a"]);
});

test("picked icons match any one of them", () => {
  expect(hidden({ icons: ["icon:star"] })).toEqual(["m:a1", "m:b", "n", "s"]);
  expect(hidden({ icons: ["icon:star", "symbol:database"] })).toEqual(["m:a1", "m:b", "n"]);
  expect(hidden({ icons: ["symbol:database"], mode: "hide" })).toEqual(["s"]);
});

test("colour matches the branch colour, and conditions combine", () => {
  // a1 inherits sky from a.
  expect(hidden({ colors: ["hue:sky"], mode: "hide" })).toEqual(["m:a", "m:a1", ...hiddenShapes("sky")]);
  expect(hidden({ colors: ["sticky:butter", "hue:rose"], icon: "without" })).toContain("s");
  expect(hidden({ colors: ["hue:sky"], text: "target" })).toContain("m:b");
});

/** The default shape's hue decides whether a colour condition catches it. */
function hiddenShapes(hue: string): string[] {
  return filterNodes(board()).find((n) => n.key === "s")!.color === `hue:${hue}` ? ["s"] : [];
}

test("a mind map is hidden only when all its topics are", () => {
  const doc = board();
  const result = run({ text: "box" }, doc);
  expect(isItemHidden(doc, result.hidden, "m")).toBe(true);
  expect(isItemHidden(doc, result.hidden, "s")).toBe(false);
});

test("nodes made after the filter was set, and the one being edited, stay visible", () => {
  const doc = board();
  const filter = { ...NO_FILTER, text: "nothing matches" };
  const keys = new Set(filterNodes(doc).map((n) => n.key));
  keys.delete("s");
  const result = applyFilter(doc, filter, keys, "n");
  expect(result.hidden.has("s")).toBe(false);
  expect(result.hidden.has("n")).toBe(false);
});

test("setting a filter deselects what it hides, and hidden nodes cannot be selected", () => {
  useBoardStore.getState().load(board());
  const ui = useUiStore.getState();
  ui.setSelection(["s", "n"]);
  ui.setFilter({ ...NO_FILTER, text: "target" });
  expect([...useUiStore.getState().selection]).toEqual(["s"]);
  ui.setSelection(["s", "n", "m"]);
  expect([...useUiStore.getState().selection]).toEqual(["s", "m"]);
  ui.setTopic({ mapId: "m", topicId: "b" });
  expect(useUiStore.getState().topic).toBeNull();
});
