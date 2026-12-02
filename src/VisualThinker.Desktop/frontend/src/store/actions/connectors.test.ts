import { beforeEach, describe, expect, test } from "vitest";
import {
  endTargetAt,
  facingSide,
  layoutConnector,
  layoutInDoc,
  PIN_RADIUS,
  reconnectTargetAt,
  placeWithSideAt,
} from "@/geometry/connectorLayout";
import { itemBounds } from "@/geometry/bounds";
import type { Measurer } from "@/geometry/text";
import { DEFAULT_SIZES, defaultShapeStyleFor, emptyDocState } from "@/model/defaults";
import { deserialize, serialize } from "@/model/serialize";
import type { ConnectorItem, ShapeItem, ShapeKind } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { toFlowEdges } from "@/store/flowAdapter";
import { deleteItems } from "./items";
import {
  addConnector,
  addShapeAndConnect,
  PICKER_KINDS,
  reconnectEnd,
  removeEmptyLabel,
  setConnectorLabel,
  setConnectorLabelT,
  unpinEnd,
  updateConnectors,
} from "./connectors";
import { toSvg } from "@/features/export/toSvg";
import { defaultExportOptions } from "@/features/export/exportOptions";

const measurer: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };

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
    autoGrow: false,
  };
}

function load(...items: ShapeItem[]) {
  const d = emptyDocState();
  for (const i of items) {
    d.items[i.id] = i;
    d.order.push(i.id);
  }
  useBoardStore.getState().load(d);
}

const doc = () => useBoardStore.getState().doc;
const conn = (id: string) => doc().items[id] as ConnectorItem;

beforeEach(() =>
  load(shape("a", "rectangle", 0, 0), shape("b", "rectangle", 400, 0), shape("c", "diamond", 400, 300)),
);

describe("addConnector", () => {
  test("rectangles get a straight connector with an arrow and the source stroke", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    expect(conn(id)).toMatchObject({
      routing: "straight",
      start: "none",
      end: "arrow",
      stroke: "sky.strong",
      strokeWidth: 2,
      source: { itemId: "a" },
      target: { itemId: "b" },
    });
    expect(doc().order.at(-1)).toBe(id);
  });

  test("a flowchart shape at either end makes it an elbow", () => {
    expect(conn(addConnector({ itemId: "a" }, { itemId: "c" })!).routing).toBe("elbow");
    expect(conn(addConnector({ itemId: "c" }, { itemId: "a" })!).routing).toBe("elbow");
  });

  test("pinned sides are stored; free ends carry no side key", () => {
    const id = addConnector({ itemId: "a", side: "right" }, { itemId: "b" })!;
    expect(conn(id).source).toEqual({ itemId: "a", side: "right" });
    expect(conn(id).target).toEqual({ itemId: "b" });
  });

  test("refuses itself, missing items and is one undo step", () => {
    expect(addConnector({ itemId: "a" }, { itemId: "a" })).toBeNull();
    expect(addConnector({ itemId: "a" }, { itemId: "nope" })).toBeNull();
    const before = useBoardStore.getState().past.length;
    addConnector({ itemId: "a" }, { itemId: "b" });
    expect(useBoardStore.getState().past.length).toBe(before + 1);
    useBoardStore.getState().undo();
    expect(Object.values(doc().items).some((i) => i.type === "connector")).toBe(false);
  });
});

describe("layout follows the shapes", () => {
  test("moving a shape moves the connector's anchor", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    const before = layoutInDoc(doc(), conn(id))!;
    expect(before.to).toEqual({ x: 400, y: 40 }); // left side of b
    useBoardStore.getState().apply("move", (d) => {
      const b = d.items.b;
      if (b?.type === "shape") b.y = 200;
    });
    const after = layoutInDoc(doc(), conn(id))!;
    expect(after.to.y).toBeGreaterThan(before.to.y);
    expect(after.full.d).not.toBe(before.full.d);
  });

  test("a pinned side is kept even when another side would be nearer", () => {
    const id = addConnector({ itemId: "a", side: "top" }, { itemId: "b" })!;
    const l = layoutInDoc(doc(), conn(id))!;
    expect(l.fromSide).toBe("top");
    expect(l.from).toEqual({ x: 80, y: 0 });
    unpinEnd(id, "source");
    expect(layoutInDoc(doc(), conn(id))!.fromSide).toBe("right");
  });

  test("filled markers pull the line back by their inset; the open arrow does not", () => {
    const spec = { routing: "straight", strokeWidth: 2, source: {}, target: {} } as const;
    const a = { x: 0, y: 0, w: 100, h: 50 };
    const b = { x: 300, y: 0, w: 100, h: 50 };
    const filled = layoutConnector({ ...spec, start: "none", end: "triangle" }, a, b);
    const open = layoutConnector({ ...spec, start: "none", end: "arrow" }, a, b);
    expect(filled.full.length).toBe(200);
    expect(filled.line.length).toBeCloseTo(200 - filled.endMarker!.inset, 6);
    expect(open.line.length).toBe(200);
  });

  test("a connector survives save and reopen with its pinned side", () => {
    const id = addConnector(
      { itemId: "a", side: "bottom" },
      { itemId: "b", side: "left" },
      { routing: "curved" },
    )!;
    const json = serialize(doc(), { name: "VisualThinker", version: "0.1.0" });
    const again = deserialize(json).state;
    expect((again.items[id] as ConnectorItem).source.side).toBe("bottom");
    expect((again.items[id] as ConnectorItem).target.side).toBe("left");
    expect((again.items[id] as ConnectorItem).routing).toBe("curved");
    expect(serialize(again, { name: "VisualThinker", version: "0.1.0" })).toBe(json);
  });
});

describe("reconnectEnd", () => {
  test("onto another shape reattaches; onto a side pins it; one undo step each", () => {
    load(shape("a", "rectangle", 0, 0), shape("b", "rectangle", 400, 0), shape("c", "rectangle", 400, 300));
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    expect(reconnectEnd(id, "target", { itemId: "c" })).toBe(true);
    expect(conn(id).target).toEqual({ itemId: "c" });
    expect(reconnectEnd(id, "target", { itemId: "c", side: "top" })).toBe(true);
    expect(conn(id).target).toEqual({ itemId: "c", side: "top" });
    useBoardStore.getState().undo();
    expect(conn(id).target).toEqual({ itemId: "c" });
  });

  test("refuses the other end's item, no-ops and missing items", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    expect(reconnectEnd(id, "target", { itemId: "a" })).toBe(false);
    expect(reconnectEnd(id, "target", { itemId: "b" })).toBe(false);
    expect(reconnectEnd(id, "target", { itemId: "zzz" })).toBe(false);
  });
});

describe("endTargetAt", () => {
  test("empty canvas, body of a shape, and near an anchor", () => {
    expect(endTargetAt(doc(), { x: 250, y: 200 })).toBeNull();
    expect(endTargetAt(doc(), { x: 80, y: 40 })).toEqual({ itemId: "a" }); // centre of a (160 x 80)
    expect(endTargetAt(doc(), { x: 80 + 3, y: 2 })).toEqual({ itemId: "a", side: "top" });
    expect(endTargetAt(doc(), { x: 160 - 2, y: 40 })).toEqual({ itemId: "a", side: "right" });
    expect(endTargetAt(doc(), { x: 80, y: 40 + PIN_RADIUS + 5 })).toEqual({ itemId: "a" });
  });

  test("reconnectTargetAt pins the nearest side over an item's outer part, automatic in the middle", () => {
    expect(reconnectTargetAt(doc(), { x: 80, y: 40 })).toEqual({ itemId: "a" });
    expect(reconnectTargetAt(doc(), { x: 20, y: 40 })).toEqual({ itemId: "a", side: "left" });
    expect(reconnectTargetAt(doc(), { x: 120, y: 70 })).toEqual({ itemId: "a", side: "bottom" });
    expect(reconnectTargetAt(doc(), { x: 250, y: 200 })).toBeNull();
  });

  test("the topmost item wins and connectors are not targets", () => {
    load(shape("a", "rectangle", 0, 0), shape("b", "rectangle", 20, 20));
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    expect(endTargetAt(doc(), { x: 60, y: 60 })).toEqual({ itemId: "b" });
    expect(doc().items[id]!.type).toBe("connector");
  });
});

describe("updateConnectors and deletion", () => {
  test("updates the look of connectors in one step", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    updateConnectors([id], { routing: "elbow", end: "diamond", strokeWidth: 4 });
    expect(conn(id)).toMatchObject({ routing: "elbow", end: "diamond", strokeWidth: 4 });
  });

  test("deleting a shape deletes its connectors; undo brings both back", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    deleteItems(["a"]);
    expect(doc().items[id]).toBeUndefined();
    useBoardStore.getState().undo();
    expect(doc().items[id]).toBeDefined();
  });
});

describe("flow edges and export", () => {
  test("a connector becomes one edge between its two nodes", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    const edges = toFlowEdges(doc(), new Set([id]));
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ id, source: "a", target: "b", type: "connector", selected: true });
    expect(toFlowEdges(doc(), new Set())[0]!.selected).toBe(false);
  });

  test("bounds of a connector cover its route and markers", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    const b = itemBounds(conn(id), doc())!;
    expect(b.x).toBeLessThan(160);
    expect(b.x + b.w).toBeGreaterThan(400);
  });

  test("toSvg draws connectors under the shapes; in selection scope they come along only with both ends", () => {
    addConnector({ itemId: "a", side: "right" }, { itemId: "c" });
    const all = toSvg({
      doc: doc(),
      options: defaultExportOptions(false, "light"),
      selection: new Set(),
      measurer,
    })!;
    expect(all.svg.indexOf('d="M160 40')).toBeGreaterThan(0);
    expect(all.svg.indexOf('d="M160 40')).toBeLessThan(all.svg.indexOf("translate(0,0)"));

    const opts = defaultExportOptions(true, "light");
    const both = toSvg({ doc: doc(), options: opts, selection: new Set(["a", "c"]), measurer })!;
    const one = toSvg({ doc: doc(), options: opts, selection: new Set(["a"]), measurer })!;
    expect(both.svg).toContain('d="M160 40');
    expect(one.svg).not.toContain('d="M160 40');
  });
});

describe("labels", () => {
  test("a new label goes at the given t; an existing one keeps its position", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    setConnectorLabel(id, [{ t: "Yes" }], 0.3);
    expect(conn(id).label).toEqual({ text: [{ t: "Yes" }], t: 0.3 });
    setConnectorLabel(id, [{ t: "Yes!" }], 0.9);
    expect(conn(id).label).toEqual({ text: [{ t: "Yes!" }], t: 0.3 });
  });

  test("an emptied label stays until removeEmptyLabel, which only removes empty ones", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    setConnectorLabel(id, [{ t: "x" }]);
    removeEmptyLabel(id);
    expect(conn(id).label).toBeDefined();
    setConnectorLabel(id, []);
    expect(conn(id).label).toBeDefined();
    removeEmptyLabel(id);
    expect(conn(id).label).toBeUndefined();
  });

  test("moving the label clamps t and is one undo step", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    setConnectorLabel(id, [{ t: "x" }]);
    const before = useBoardStore.getState().past.length;
    setConnectorLabelT(id, 1.7);
    expect(conn(id).label!.t).toBe(1);
    setConnectorLabelT(id, 0.123456);
    expect(conn(id).label!.t).toBe(0.123);
    expect(useBoardStore.getState().past.length).toBe(before + 2);
    useBoardStore.getState().undo();
    expect(conn(id).label!.t).toBe(1);
  });

  test("labels survive save and reopen and are exported with a canvas-coloured box", () => {
    const id = addConnector({ itemId: "a", side: "right" }, { itemId: "b", side: "left" })!;
    setConnectorLabel(id, [{ t: "Approved" }], 0.4);
    const json = serialize(doc(), { name: "VisualThinker", version: "0.1.0" });
    expect((deserialize(json).state.items[id] as ConnectorItem).label).toEqual({
      text: [{ t: "Approved" }],
      t: 0.4,
    });

    const opts = defaultExportOptions(false, "light");
    const svg = toSvg({ doc: doc(), options: opts, selection: new Set(), measurer })!.svg;
    expect(svg).toContain("Approved");
    expect(svg).toContain('rx="4" fill="#FAFAF7"');
    const transparent = toSvg({
      doc: doc(),
      options: { ...opts, background: "transparent" },
      selection: new Set(),
      measurer,
    })!.svg;
    expect(transparent).toContain("Approved");
    expect(transparent).not.toContain('rx="4"');
  });

  test("the label enlarges the connector's bounds when it sticks out", () => {
    const id = addConnector({ itemId: "a" }, { itemId: "b" })!;
    const plain = itemBounds(conn(id), doc(), measurer)!;
    setConnectorLabel(id, [{ t: "A very long label that sticks out of the line" }], 0.5);
    const labelled = itemBounds(conn(id), doc(), measurer)!;
    expect(labelled.h).toBeGreaterThan(plain.h);
  });
});

describe("shape picker: placement", () => {
  const box = { x: 0, y: 0, w: 160, h: 80 };
  test("the new shape's facing side is opposite the start side, or faces back along the dominant direction", () => {
    expect(facingSide(box, "right", { x: 300, y: 40 })).toBe("left");
    expect(facingSide(box, "bottom", { x: 80, y: 200 })).toBe("top");
    expect(facingSide(box, undefined, { x: 400, y: 50 })).toBe("left");
    expect(facingSide(box, undefined, { x: -200, y: 50 })).toBe("right");
    expect(facingSide(box, undefined, { x: 90, y: 300 })).toBe("top");
    expect(facingSide(box, undefined, { x: 90, y: -300 })).toBe("bottom");
  });

  test("the middle of the facing side lands on the drop point", () => {
    const size = { w: 160, h: 80 };
    expect(placeWithSideAt({ x: 500, y: 300 }, size, "left")).toEqual({ x: 500, y: 260 });
    expect(placeWithSideAt({ x: 500, y: 300 }, size, "right")).toEqual({ x: 340, y: 260 });
    expect(placeWithSideAt({ x: 500, y: 300 }, size, "top")).toEqual({ x: 420, y: 300 });
    expect(placeWithSideAt({ x: 500, y: 300 }, size, "bottom")).toEqual({ x: 420, y: 220 });
  });
});

describe("addShapeAndConnect", () => {
  test("creates the shape beside the drop point, joined to the start with a pinned facing side", () => {
    const id = addShapeAndConnect({ itemId: "a", side: "right" }, { x: 600, y: 200 }, "ellipse")!;
    const made = doc().items[id]!;
    expect(made.type === "shape" && made.kind).toBe("ellipse");
    if (made.type !== "shape") throw new Error("shape expected");
    // Left side of the new shape touches the drop point (within the 8 px grid snap).
    expect(Math.abs(made.x - 600)).toBeLessThanOrEqual(4);
    expect(Math.abs(made.y + made.h / 2 - 200)).toBeLessThanOrEqual(4);
    const c = Object.values(doc().items).find((i): i is ConnectorItem => i.type === "connector")!;
    expect(c.source).toEqual({ itemId: "a", side: "right" });
    expect(c.target).toEqual({ itemId: id, side: "left" });
  });

  test("the shape and the connector are one undo step", () => {
    const before = useBoardStore.getState().past.length;
    addShapeAndConnect({ itemId: "a", side: "bottom" }, { x: 100, y: 400 }, "diamond");
    expect(useBoardStore.getState().past.length).toBe(before + 1);
    useBoardStore.getState().undo();
    expect(Object.keys(doc().items).sort()).toEqual(["a", "b", "c"]);
  });

  test("a flowchart kind gives an elbow connector; a plain rectangle a straight one", () => {
    addShapeAndConnect({ itemId: "a", side: "right" }, { x: 600, y: 0 }, "diamond");
    addShapeAndConnect({ itemId: "a", side: "right" }, { x: 600, y: 200 }, "rectangle");
    const routings = Object.values(doc().items)
      .filter((i): i is ConnectorItem => i.type === "connector")
      .map((c) => c.routing);
    expect(routings).toEqual(["elbow", "straight"]);
  });

  test("a missing start item creates nothing", () => {
    expect(addShapeAndConnect({ itemId: "nope" }, { x: 0, y: 0 }, "rectangle")).toBeNull();
    expect(Object.keys(doc().items)).toHaveLength(3);
  });

  test("the picker offers the plan's shapes", () => {
    expect([...PICKER_KINDS]).toEqual([
      "rectangle",
      "roundedRectangle",
      "ellipse",
      "diamond",
      "pill",
      "parallelogram",
    ]);
  });
});
