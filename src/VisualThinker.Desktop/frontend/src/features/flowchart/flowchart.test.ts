import { beforeEach, describe, expect, test } from "vitest";
import { DEFAULT_SIZES, defaultShapeStyleFor, emptyDocState } from "@/model/defaults";
import type { ConnectorItem, DocState, ShapeItem, ShapeKind } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { insertionFinder } from "./insertion";
import { addConnector, insertShape, setConnectorLabel } from "@/store/actions/connectors";
import { quickAddAndEdit, quickAddFrom } from "@/store/actions/quickAdd";
import { connectedShapes, navigate } from "./navigation";
import { OVERLAP_MARGIN, planQuickAdd, QUICK_ADD_GAP, SHIFT_STEP } from "./quickAdd";

function shape(id: string, kind: ShapeKind, x: number, y: number): ShapeItem {
  return {
    id,
    type: "shape",
    kind,
    x,
    y,
    ...DEFAULT_SIZES[kind],
    style: defaultShapeStyleFor(kind),
    label: [],
    autoGrow: true,
  };
}

function docOf(...items: ShapeItem[]): DocState {
  const d = emptyDocState();
  for (const i of items) {
    d.items[i.id] = i;
    d.order.push(i.id);
  }
  return d;
}

const doc = () => useBoardStore.getState().doc;
const connectors = () => Object.values(doc().items).filter((i): i is ConnectorItem => i.type === "connector");
const shapes = () => Object.values(doc().items).filter((i): i is ShapeItem => i.type === "shape");

describe("planQuickAdd", () => {
  const a = shape("a", "rectangle", 100, 100); // 160 x 80, centre (180, 140)
  const d = docOf(a);

  test("puts the copy 64 px away on each side, centres aligned", () => {
    expect(planQuickAdd(d, "a", "right")).toEqual({ x: 100 + 160 + QUICK_ADD_GAP, y: 100 });
    expect(planQuickAdd(d, "a", "left")).toEqual({ x: 100 - QUICK_ADD_GAP - 160, y: 100 });
    expect(planQuickAdd(d, "a", "bottom")).toEqual({ x: 100, y: 100 + 80 + QUICK_ADD_GAP });
    expect(planQuickAdd(d, "a", "top")).toEqual({ x: 100, y: 100 - QUICK_ADD_GAP - 80 });
  });

  test("a taken spot shifts sideways in 24 px steps, alternating + and -", () => {
    const first = planQuickAdd(d, "a", "right")!; // (324, 100)
    const blocker = shape("b", "rectangle", first.x, first.y);
    const second = planQuickAdd(docOf(a, blocker), "a", "right")!;
    expect(second.x).toBe(first.x); // perpendicular shift only, never along the add direction
    // Moving by one step (24) still overlaps a 80 px tall blocker: the first free spot is far enough away.
    expect(Math.abs(second.y - first.y) % SHIFT_STEP).toBe(0);
    expect(second.y).not.toBe(first.y);
    expect(second.y).toBeGreaterThan(first.y); // +, tried before -

    const both = docOf(a, blocker, shape("c", "rectangle", second.x, second.y));
    const third = planQuickAdd(both, "a", "right")!;
    expect(third.y).toBeLessThan(first.y); // the - side comes next
  });

  test("the margin counts: a neighbour 4 px away blocks the spot, one 8+ px away does not", () => {
    const first = planQuickAdd(d, "a", "right")!;
    const near = shape("n", "rectangle", first.x + 160 + 4, first.y);
    const far = shape("f", "rectangle", first.x + 160 + OVERLAP_MARGIN, first.y);
    expect(planQuickAdd(docOf(a, near), "a", "right")).not.toEqual(first);
    expect(planQuickAdd(docOf(a, far), "a", "right")).toEqual(first);
  });

  test("vertical adds shift horizontally; missing or unattachable items give null", () => {
    const first = planQuickAdd(d, "a", "bottom")!;
    const shifted = planQuickAdd(docOf(a, shape("b", "rectangle", first.x, first.y)), "a", "bottom")!;
    expect(shifted.y).toBe(first.y);
    expect(shifted.x).not.toBe(first.x);
    expect(planQuickAdd(d, "zzz", "right")).toBeNull();
  });
});

describe("quickAddFrom", () => {
  beforeEach(() => {
    useBoardStore
      .getState()
      .load(docOf(shape("a", "rectangle", 100, 100), shape("dec", "diamond", 100, 400)));
    useUiStore.setState({ selection: new Set(), editing: null, language: "en" });
  });

  test("adds a styled copy with empty text, joined by an elbow arrow with both sides pinned", () => {
    const src = doc().items.a as ShapeItem;
    const id = quickAddFrom("a", "right")!;
    const made = doc().items[id] as ShapeItem;
    expect(made).toMatchObject({ kind: "rectangle", w: src.w, h: src.h, label: [] });
    expect(made.style).toEqual(src.style);
    expect(made.style).not.toBe(src.style); // a copy, not a shared object
    const [c] = connectors();
    expect(c).toMatchObject({
      routing: "elbow",
      end: "arrow",
      source: { itemId: "a", side: "right" },
      target: { itemId: id, side: "left" },
    });
    expect(c!.label).toBeUndefined();
  });

  test("the shape and connector are one undo step", () => {
    const before = useBoardStore.getState().past.length;
    quickAddFrom("a", "bottom");
    expect(useBoardStore.getState().past.length).toBe(before + 1);
    useBoardStore.getState().undo();
    expect(shapes()).toHaveLength(2);
    expect(connectors()).toHaveLength(0);
  });

  test("connectors leaving a diamond get Yes, then No, then nothing", () => {
    quickAddFrom("dec", "right");
    quickAddFrom("dec", "bottom");
    quickAddFrom("dec", "left");
    const labels = connectors().map((c) => c.label?.text.map((r) => r.t).join(""));
    expect(labels).toEqual(["Yes", "No", undefined]);
  });

  test("Yes and No follow the interface language", () => {
    useUiStore.setState({ language: "ar" });
    quickAddFrom("dec", "right");
    quickAddFrom("dec", "bottom");
    expect(connectors().map((c) => c.label?.text[0]?.t)).toEqual(["نعم", "لا"]);
  });

  test("copies keep a diamond a diamond", () => {
    const id = quickAddFrom("dec", "right")!;
    expect((doc().items[id] as ShapeItem).kind).toBe("diamond");
  });

  test("a crowded side shifts the new shape instead of overlapping", () => {
    const first = quickAddFrom("a", "right")!;
    const second = quickAddFrom("a", "right")!;
    const f = doc().items[first] as ShapeItem;
    const s = doc().items[second] as ShapeItem;
    expect(s.x).toBe(f.x);
    expect(Math.abs(s.y - f.y)).toBeGreaterThanOrEqual(f.h + OVERLAP_MARGIN);
  });

  test("quickAddAndEdit selects the new shape and starts editing it", () => {
    const id = quickAddAndEdit("a", "right")!;
    expect([...useUiStore.getState().selection]).toEqual([id]);
    expect(useUiStore.getState().editing).toBe(id);
  });

  test("not a shape, or missing: nothing happens", () => {
    expect(quickAddFrom("zzz", "right")).toBeNull();
    const c = addConnector({ itemId: "a" }, { itemId: "dec" })!;
    expect(quickAddFrom(c, "right")).toBeNull();
    expect(shapes()).toHaveLength(2);
  });
});

describe("navigation", () => {
  // top -> mid -> (left, right) ; right -> end ; side -> mid (incoming only for mid)
  const items = [
    shape("top", "rectangle", 200, 0),
    shape("mid", "rectangle", 200, 200),
    shape("left", "rectangle", 0, 400),
    shape("right", "rectangle", 400, 400),
    shape("end", "rectangle", 400, 600),
    shape("lone", "rectangle", 900, 0),
  ];
  const link = (a: string, b: string) => {
    addConnector({ itemId: a }, { itemId: b });
  };

  beforeEach(() => {
    useBoardStore.getState().load(docOf(...items));
    link("top", "mid");
    link("mid", "right"); // created before "left" so ordering must come from position, not creation order
    link("mid", "left");
    link("right", "end");
  });

  test("outgoing targets come first, top-to-bottom then left-to-right, then incoming sources", () => {
    expect(connectedShapes(doc(), "mid")).toEqual(["left", "right", "top"]); // same y: left before right
    expect(connectedShapes(doc(), "top")).toEqual(["mid"]);
    expect(connectedShapes(doc(), "end")).toEqual(["right"]);
    expect(connectedShapes(doc(), "lone")).toEqual([]);
  });

  test("Tab follows the chart forwards, Shift+Tab goes back", () => {
    expect(navigate(doc(), "top", "next")).toBe("mid");
    expect(navigate(doc(), "mid", "next")).toBe("left");
    expect(navigate(doc(), "mid", "previous")).toBe("top");
    expect(navigate(doc(), "right", "next")).toBe("end");
    expect(navigate(doc(), "end", "next")).toBe("right"); // no outgoing: falls back to the source
    expect(navigate(doc(), "end", "previous")).toBe("right");
  });

  test("a shape with no connections stays put", () => {
    expect(navigate(doc(), "lone", "next")).toBeNull();
    expect(navigate(doc(), "missing", "next")).toBeNull();
  });

  test("a shape joined both ways, or twice, is listed once (as outgoing, in position order)", () => {
    link("mid", "top"); // top now is both a source and a target of mid
    link("mid", "left"); // a second connector to the same target
    expect(connectedShapes(doc(), "mid")).toEqual(["top", "left", "right"]);
  });
});

describe("extending and inserting", () => {
  const a = shape("a", "rectangle", 0, 0);
  const dragged = shape("d", "rectangle", 112, 0);
  test("a connected pair sets the spacing in both directions", () => {
    useBoardStore.getState().load(docOf(a, shape("b", "rectangle", 256, 0)));
    addConnector({ itemId: "a" }, { itemId: "b" });
    expect(docAfterAdd("b", "right")).toMatchObject({ x: 512, y: 0 });
    expect(docAfterAdd("a", "left")).toMatchObject({ x: -256, y: 0 });
    function docAfterAdd(from: string, side: "right" | "left") {
      const id = quickAddFrom(from, side)!;
      return doc().items[id];
    }
  });

  test.each(["straight", "elbow", "curved"] as const)(
    "splits a %s line once and keeps its style and label",
    (routing) => {
      useBoardStore
        .getState()
        .load(docOf(a, shape("b", "rectangle", 224, 0), shape("d", "rectangle", 112, 300)));
      const id = addConnector(
        { itemId: "a", side: "right" },
        { itemId: "b", side: "left" },
        { routing, strokeStyle: "dashed", end: "arrow" },
      )!;
      setConnectorLabel(id, [{ t: "Yes" }], 0.3);
      const next = quickAddFrom("b", "right")!;
      const before = doc();
      const find = insertionFinder(before, "d");
      expect(find({ ...dragged, y: 40 }, 1)).toBeNull();
      expect(insertionFinder(before, "a")(dragged, 1)).toBeNull();
      insertShape(find(dragged, 1)!);
      expect(doc().items.d).toMatchObject({ x: 224 });
      expect(doc().items.b).toMatchObject({ x: 448 });
      expect(doc().items[next]).toMatchObject({ x: 672 });
      const first = connectors().find((e) => e.id === id);
      const second = connectors().find((e) => e.source.itemId === "d");
      expect(first).toMatchObject({
        id,
        source: { itemId: "a", side: "right" },
        target: { itemId: "d" },
        label: { text: [{ t: "Yes" }] },
      });
      expect(second).toMatchObject({
        source: { itemId: "d" },
        target: { itemId: "b", side: "left" },
        routing,
        strokeStyle: "dashed",
        end: "arrow",
      });
      expect(second!.label).toBeUndefined();
      useBoardStore.getState().undo();
      expect(doc()).toEqual(before);
    },
  );

  test("does not push a locked neighbour", () => {
    useBoardStore
      .getState()
      .load(
        docOf(a, { ...shape("b", "rectangle", 224, 0), locked: true }, shape("d", "rectangle", 112, 300)),
      );
    addConnector({ itemId: "a" }, { itemId: "b" });
    expect(insertionFinder(doc(), "d")(dragged, 1)).toBeNull();
  });
});
