import { describe, expect, test } from "vitest";
import { defaultShapeStyle, emptyDocState } from "@/model/defaults";
import type { Item, ShapeItem } from "@/model/types";
import { isNodeItem, nodeFor, toFlowNodes } from "./flowAdapter";

const shape = (id: string, extra: Partial<ShapeItem> = {}): ShapeItem => ({
  id,
  type: "shape",
  kind: "rectangle",
  x: 5,
  y: 6,
  w: 160,
  h: 80,
  style: defaultShapeStyle(),
  label: [],
  autoGrow: false,
  ...extra,
});

describe("flowAdapter", () => {
  test("builds nodes in z-order and skips connectors and mind maps", () => {
    const doc = emptyDocState();
    const connector: Item = {
      id: "k",
      type: "connector",
      source: { itemId: "a" },
      target: { itemId: "b" },
      routing: "curved",
      start: "none",
      end: "arrow",
      stroke: "slate.strong",
      strokeWidth: 2,
      strokeStyle: "solid",
    };
    doc.items = { a: shape("a"), b: shape("b", { locked: true }), k: connector };
    doc.order = ["b", "k", "a", "missing"];
    const nodes = toFlowNodes(doc, new Set(["a"]));
    expect(nodes.map((n) => n.id)).toEqual(["b", "a"]);
    expect(nodes[0]).toMatchObject({
      draggable: false,
      selected: false,
      position: { x: 5, y: 6 },
      width: 160,
    });
    expect(nodes[1]).toMatchObject({ draggable: true, selected: true });
    expect(isNodeItem(connector)).toBe(false);
  });

  test("node objects keep their identity for an unchanged item", () => {
    const item = shape("a");
    expect(nodeFor(item, false)).toBe(nodeFor(item, false));
    expect(nodeFor(item, true)).toBe(nodeFor(item, true));
    expect(nodeFor(item, true)).not.toBe(nodeFor(item, false));
    expect(nodeFor({ ...item, x: 9 }, false)).not.toBe(nodeFor(item, false));
  });
});
