import { describe, expect, test } from "vitest";
import type { Measurer } from "@/geometry/text";
import type { Id, MindMapItem } from "@/model/types";
import { navigateTopic, selectionAfterRemoval } from "./keyboard";
import { layoutMindMap } from "./layout";
import { toggleCollapse } from "./model";

const fake: Measurer = { width: (text, f) => [...text].length * f.sizePx * 0.6 };

function build(layout: MindMapItem["layout"], spec: Record<string, string[]>): MindMapItem {
  const topics: MindMapItem["topics"] = { r: { id: "r", parentId: null, order: 0, label: [{ t: "Root" }] } };
  for (const [p, kids] of Object.entries(spec))
    for (const [i, k] of kids.entries()) topics[k] = { id: k, parentId: p, order: i, label: [{ t: k }] };
  return { id: "m", type: "mindmap", x: 0, y: 0, layout, rootId: "r", topics };
}

const nav = (m: MindMapItem, id: Id, key: Parameters<typeof navigateTopic>[3]) =>
  navigateTopic(m, layoutMindMap(m, fake), id, key);

describe("navigateTopic: right layout", () => {
  const m = build("right", { r: ["a", "b"], a: ["a1", "a2"], b: ["b1"] });
  test("Right goes to the first child, Left to the parent", () => {
    expect(nav(m, "r", "ArrowRight")).toBe("a");
    expect(nav(m, "a", "ArrowRight")).toBe("a1");
    expect(nav(m, "a1", "ArrowLeft")).toBe("a");
    expect(nav(m, "a", "ArrowLeft")).toBe("r");
    expect(nav(m, "r", "ArrowLeft")).toBeNull();
    expect(nav(m, "a1", "ArrowRight")).toBeNull();
  });
  test("Up / Down: siblings, then cousins by position", () => {
    expect(nav(m, "a1", "ArrowDown")).toBe("a2");
    expect(nav(m, "a2", "ArrowUp")).toBe("a1");
    expect(nav(m, "a", "ArrowDown")).toBe("b");
    expect(nav(m, "a2", "ArrowDown")).toBe("b1"); // no sibling below: the cousin that follows
    expect(nav(m, "b1", "ArrowUp")).toBe("a2");
    expect(nav(m, "a1", "ArrowUp")).toBeNull();
    expect(nav(m, "r", "ArrowDown")).toBeNull();
  });
  test("a collapsed topic has no children to enter", () => {
    expect(nav(toggleCollapse(m, "a"), "a", "ArrowRight")).toBeNull();
  });
});

describe("navigateTopic: balanced layout", () => {
  const m = build("balanced", { r: ["a", "b", "c", "d"], a: ["a1"], b: ["b1"], c: ["c1"], d: ["d1"] });
  const rects = layoutMindMap(m, fake);
  const side = (id: Id) => (rects.get(id)!.x < 0 ? "left" : "right");

  test("both sides are used and Left / Right from the root pick the first branch on that side", () => {
    expect(["a", "b", "c", "d"].some((id) => side(id) === "left")).toBe(true);
    const right = nav(m, "r", "ArrowRight")!;
    const left = nav(m, "r", "ArrowLeft")!;
    expect(side(right)).toBe("right");
    expect(side(left)).toBe("left");
  });
  test("outward goes to the child, inward to the parent, on each side", () => {
    for (const id of ["a", "b", "c", "d"]) {
      const outward = side(id) === "right" ? "ArrowRight" : "ArrowLeft";
      const inward = side(id) === "right" ? "ArrowLeft" : "ArrowRight";
      expect(nav(m, id, outward)).toBe(`${id}1`);
      expect(nav(m, `${id}1`, inward)).toBe(id);
      expect(nav(m, id, inward)).toBe("r");
    }
  });
  test("Up / Down walk the siblings in order even when they sit on different sides", () => {
    expect(nav(m, "a", "ArrowDown")).toBe("b");
    expect(nav(m, "d", "ArrowUp")).toBe("c");
  });
});

describe("navigateTopic: down layout", () => {
  const m = build("down", { r: ["a", "b"], a: ["a1"] });
  test("Down is the first child, Up the parent, Left / Right the siblings", () => {
    expect(nav(m, "r", "ArrowDown")).toBe("a");
    expect(nav(m, "a", "ArrowUp")).toBe("r");
    expect(nav(m, "a", "ArrowRight")).toBe("b");
    expect(nav(m, "b", "ArrowLeft")).toBe("a");
    expect(nav(m, "a", "ArrowDown")).toBe("a1");
  });
});

describe("selectionAfterRemoval", () => {
  const m = build("right", { r: ["a", "b", "c"], c: ["c1"] });
  test("next sibling, else previous, else parent", () => {
    expect(selectionAfterRemoval(m, "a")).toBe("b");
    expect(selectionAfterRemoval(m, "c")).toBe("b");
    expect(selectionAfterRemoval(m, "c1")).toBe("c");
    expect(selectionAfterRemoval(m, "r")).toBeNull();
  });
});
