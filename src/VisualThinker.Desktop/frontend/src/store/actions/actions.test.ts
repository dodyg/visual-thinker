import { beforeEach, describe, expect, test } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import { shapePath } from "@/geometry/shapes";
import { MIN_SIZE, fittedHeight, neededHeight } from "@/geometry/autogrow";
import type { Measurer } from "@/geometry/text";
import { handleKey } from "@/features/shortcuts/keymap";
import { emptyDocState } from "@/model/defaults";
import type { ConnectorItem, ShapeItem } from "@/model/types";
import { symbols } from "@/features/library/symbols";
import { useBoardStore } from "../boardStore";
import { useUiStore } from "../uiStore";
import { addShape, arrange, deleteItems, setLabel, snap } from "./items";
import { setCornerRadius, setHue, setShapeKind, setSymbol, updateStyle, updateTextStyle } from "./styles";

const fake: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };

const shapes = () => Object.values(useBoardStore.getState().doc.items) as ShapeItem[];
const get = (id: string) => useBoardStore.getState().doc.items[id] as ShapeItem;

beforeEach(() => {
  setMeasurerForTests(fake);
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({ selection: new Set(), editing: null, tool: "select" });
});

describe("addShape", () => {
  test("centres the shape on the point, snapped to 8 px, last in z-order", () => {
    const id = addShape("rectangle", 100, 100);
    expect(get(id)).toMatchObject({ x: 24, y: 64, w: 160, h: 80, autoGrow: true, kind: "rectangle" });
    expect(snap(13)).toBe(16);
    const id2 = addShape("circle", 0, 0);
    expect(useBoardStore.getState().doc.order).toEqual([id, id2]);
  });

  test("text shapes have no fill or stroke", () => {
    expect(get(addShape("text", 0, 0)).style).toMatchObject({ fill: "none", stroke: "none" });
  });

  test("undo removes the shape", () => {
    addShape("diamond", 0, 0);
    useBoardStore.getState().undo();
    expect(shapes()).toHaveLength(0);
  });
});

describe("styles", () => {
  test("every change is undoable", () => {
    const id = addShape("rectangle", 0, 0);
    updateStyle([id], { strokeStyle: "dashed", strokeWidth: 4, shadow: "soft", opacity: 0.5 });
    expect(get(id).style).toMatchObject({
      strokeStyle: "dashed",
      strokeWidth: 4,
      shadow: "soft",
      opacity: 0.5,
    });
    useBoardStore.getState().undo();
    expect(get(id).style).toMatchObject({ strokeStyle: "solid", strokeWidth: 2, shadow: "none", opacity: 1 });
  });

  test("setHue sets soft fill and strong stroke, skips text shapes, clears explicit text colour", () => {
    const a = addShape("rectangle", 0, 0);
    const t = addShape("text", 0, 0);
    updateTextStyle([a], { color: "rose.strong" });
    setHue([a, t], "teal");
    expect(get(a).style).toMatchObject({ fill: "teal.base", stroke: "teal.strong" });
    expect(get(a).style.text.color).toBeUndefined();
    expect(get(t).style).toMatchObject({ fill: "none", stroke: "none" });
  });

  test("setSymbol swaps the icon and renames a label that still shows the old name", () => {
    const [a, b] = symbols.filter((x) => x.category === "azure");
    const id = addShape("roundedRectangle", 0, 0);
    useBoardStore.getState().apply("seed", (d) => {
      const s = d.items[id] as ShapeItem;
      s.symbol = a!.id;
      s.label = [{ t: a!.name }];
    });
    setSymbol([id], b!.id);
    expect(get(id).symbol).toBe(b!.id);
    expect(get(id).label).toEqual([{ t: b!.name }]);
    useBoardStore
      .getState()
      .apply("rename", (d) => void ((d.items[id] as ShapeItem).label = [{ t: "Mine" }]));
    setSymbol([id], a!.id);
    expect(get(id).label).toEqual([{ t: "Mine" }]);
  });

  test("setShapeKind to text clears fill; back restores; circles become square", () => {
    const id = addShape("rectangle", 0, 0);
    setShapeKind([id], "text");
    expect(get(id).style).toMatchObject({ fill: "none", stroke: "none" });
    setShapeKind([id], "rectangle");
    expect(get(id).style).toMatchObject({ fill: "sky.soft", stroke: "sky.strong" });
    setShapeKind([id], "circle");
    expect(get(id)).toMatchObject({ x: -40, y: -40, w: 80, h: 80 });
  });

  test("small shapes keep their size when switching kind", () => {
    const id = addShape("smallCircle", 0, 0);
    setShapeKind([id], "rectangle");
    expect(get(id)).toMatchObject({ w: 40, h: 40, kind: "rectangle" });
  });

  test("corner radius switches between rectangle and rounded rectangle", () => {
    const id = addShape("rectangle", 0, 0);
    setCornerRadius([id], 16);
    expect(get(id).kind).toBe("roundedRectangle");
    expect(get(id).style.cornerRadius).toBe(16);
    setCornerRadius([id], 0);
    expect(get(id).kind).toBe("rectangle");
    setCornerRadius([id], 4);
    expect(get(id).kind).toBe("roundedRectangle");
  });

  test("soft and fully round corner steps are accepted and clamp to the shape", () => {
    const id = addShape("rectangle", 0, 0);
    for (const r of [24, 32, 999] as const) {
      setCornerRadius([id], r);
      expect(get(id).style.cornerRadius).toBe(r);
    }
    const { d } = shapePath("roundedRectangle", 100, 40, 999);
    expect(d).toContain("A20 20");
  });

  test("unknown ids are ignored", () => {
    updateStyle(["missing"], { strokeWidth: 3 });
    expect(shapes()).toHaveLength(0);
  });
});

describe("autoGrow", () => {
  test("a long label grows the height; shorter text never shrinks it", () => {
    const id = addShape("rectangle", 0, 0);
    setLabel(id, [{ t: "word ".repeat(40) }], fake);
    const grown = get(id).h;
    expect(grown).toBeGreaterThan(80);
    setLabel(id, [{ t: "x" }], fake);
    expect(get(id).h).toBe(grown);
  });

  test("autoGrow off keeps the size; text style changes re-fit", () => {
    const id = addShape("rectangle", 0, 0);
    useBoardStore.getState().apply("off", (d) => void ((d.items[id] as ShapeItem).autoGrow = false));
    setLabel(id, [{ t: "word ".repeat(40) }], fake);
    expect(get(id).h).toBe(80);
    useBoardStore.getState().apply("on", (d) => void ((d.items[id] as ShapeItem).autoGrow = true));
    updateTextStyle([id], { size: "XL" }, fake);
    expect(get(id).h).toBeGreaterThan(80);
  });

  test("needed and fitted heights", () => {
    const id = addShape("diamond", 0, 0);
    const item = get(id);
    expect(neededHeight(item, fake)).toBe(MIN_SIZE); // empty label
    const withText = { ...item, label: [{ t: "word ".repeat(30) }] };
    expect(neededHeight(withText, fake)).toBeGreaterThan(item.h);
    expect(fittedHeight(withText, fake)).toBeGreaterThan(item.h);
    expect(fittedHeight({ ...withText, autoGrow: false }, fake)).toBe(item.h);
  });

  test("setLabel ignores unknown ids", () => {
    setLabel("missing", [{ t: "x" }], fake);
    expect(shapes()).toHaveLength(0);
  });
});

describe("delete and arrange", () => {
  test("deleteItems removes items and attached connectors; undo restores", () => {
    const a = addShape("rectangle", 0, 0);
    const b = addShape("rectangle", 300, 0);
    const k: ConnectorItem = {
      id: "k",
      type: "connector",
      source: { itemId: a },
      target: { itemId: b },
      routing: "curved",
      start: "none",
      end: "arrow",
      stroke: "slate.strong",
      strokeWidth: 2,
      strokeStyle: "solid",
    };
    useBoardStore.getState().apply("k", (d) => {
      d.items.k = k;
      d.order.push("k");
    });
    deleteItems([a]);
    expect(Object.keys(useBoardStore.getState().doc.items)).toEqual([b]);
    deleteItems([]);
    useBoardStore.getState().undo();
    expect(Object.keys(useBoardStore.getState().doc.items).sort()).toEqual([a, b, "k"].sort());
  });

  test("arrange front, back, forward, backward", () => {
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => addShape("rectangle", i * 200, 0));
    const order = () => useBoardStore.getState().doc.order;
    arrange([a!], "front");
    expect(order()).toEqual([b, c, d, a]);
    arrange([a!], "back");
    expect(order()).toEqual([a, b, c, d]);
    arrange([a!], "forward");
    expect(order()).toEqual([b, a, c, d]);
    arrange([d!], "backward");
    expect(order()).toEqual([b, a, d, c]);
    arrange([b!, a!], "forward");
    expect(order()).toEqual([d, b, a, c]);
    arrange([d!], "backward");
    expect(order()).toEqual([d, b, a, c]); // already at the back
    arrange([], "front");
    expect(order()).toEqual([d, b, a, c]);
  });
});

describe("keyboard shortcuts", () => {
  const key = (k: string, extra: Partial<Parameters<typeof handleKey>[0]> = {}) =>
    handleKey({
      key: k,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      target: document.body,
      ...extra,
    });

  test("tool keys select tools and shape kinds", () => {
    expect(key("r")).toBe(true);
    expect(useUiStore.getState()).toMatchObject({ tool: "shape", shapeKind: "rectangle" });
    key("o");
    expect(useUiStore.getState().shapeKind).toBe("ellipse");
    key("d");
    expect(useUiStore.getState().shapeKind).toBe("diamond");
    key("t");
    expect(useUiStore.getState().tool).toBe("text");
    key("v");
    expect(useUiStore.getState().tool).toBe("select");
    expect(key("q")).toBe(false);
    expect(key("R", { shiftKey: true })).toBe(false);
  });

  test("delete removes the selection but not while editing or with nothing selected", () => {
    const id = addShape("rectangle", 0, 0);
    expect(key("Delete")).toBe(false);
    useUiStore.getState().setSelection([id]);
    useUiStore.getState().setEditing(id);
    expect(key("Delete")).toBe(false);
    useUiStore.getState().setEditing(null);
    expect(key("Backspace")).toBe(true);
    expect(shapes()).toHaveLength(0);
  });

  test("undo, redo and escape", () => {
    const id = addShape("rectangle", 0, 0);
    expect(key("z", { ctrlKey: true })).toBe(true);
    expect(shapes()).toHaveLength(0);
    key("z", { ctrlKey: true, shiftKey: true });
    expect(get(id)).toBeDefined();
    key("z", { metaKey: true });
    key("y", { ctrlKey: true });
    expect(shapes()).toHaveLength(1);
    expect(key("q", { ctrlKey: true })).toBe(false);
    expect(key("r", { altKey: true })).toBe(false);
    useUiStore.getState().setTool("shape", "rectangle");
    key("Escape");
    expect(useUiStore.getState().tool).toBe("select");
    useUiStore.getState().setSelection([id]);
    key("Escape");
    expect(useUiStore.getState().selection.size).toBe(0);
  });

  test("keys are ignored in editable fields", () => {
    const input = document.createElement("input");
    expect(key("r", { target: input })).toBe(false);
  });
});
