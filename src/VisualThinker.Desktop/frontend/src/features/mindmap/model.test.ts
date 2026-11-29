import { describe, expect, test } from "vitest";
import type { Id, MindMapItem } from "@/model/types";
import {
  addChild,
  addSibling,
  branchHue,
  BRANCH_HUES,
  children,
  hiddenCount,
  removeBranch,
  reparent,
  toggleCollapse,
  visibleTopics,
} from "./model";

const empty = (): MindMapItem => ({
  id: "m",
  type: "mindmap",
  x: 0,
  y: 0,
  layout: "balanced",
  rootId: "r",
  topics: { r: { id: "r", parentId: null, order: 0, label: [{ t: "Root" }] } },
});

/** spec: parent id -> child ids in order; ids are used as given. */
function build(spec: Record<string, string[]>): MindMapItem {
  let m = empty();
  for (const [p, kids] of Object.entries(spec))
    for (const [i, k] of kids.entries())
      m = { ...m, topics: { ...m.topics, [k]: { id: k, parentId: p, order: i, label: [] } } };
  return m;
}
const ids = (m: MindMapItem, p: Id) => children(m, p).map((t) => t.id);
const orders = (m: MindMapItem, p: Id) => children(m, p).map((t) => t.order);

describe("addChild / addSibling", () => {
  test("addChild appends with the next order and does not mutate", () => {
    const m = build({ r: ["a", "b"] });
    const [m2, id] = addChild(m, "r")!;
    expect(ids(m2, "r")).toEqual(["a", "b", id]);
    expect(orders(m2, "r")).toEqual([0, 1, 2]);
    expect(Object.keys(m.topics)).toHaveLength(3);
  });
  test("addChild on a missing parent is null", () => expect(addChild(empty(), "zz")).toBeNull());
  test("addSibling below and above renumber", () => {
    const m = build({ r: ["a", "b", "c"] });
    const [below, nb] = addSibling(m, "a", "below")!;
    expect(ids(below, "r")).toEqual(["a", nb, "b", "c"]);
    expect(orders(below, "r")).toEqual([0, 1, 2, 3]);
    const [above, na] = addSibling(m, "c", "above")!;
    expect(ids(above, "r")).toEqual(["a", "b", na, "c"]);
    expect(orders(above, "r")).toEqual([0, 1, 2, 3]);
    const [first, nf] = addSibling(m, "a", "above")!;
    expect(ids(first, "r")[0]).toBe(nf);
  });
  test("addSibling on the root acts as addChild", () => {
    const [m2, id] = addSibling(empty(), "r", "below")!;
    expect(m2.topics[id]!.parentId).toBe("r");
  });
});

describe("removeBranch", () => {
  test("removes the whole branch and closes the gap", () => {
    const m = build({ r: ["a", "b", "c"], b: ["b1", "b2"], b1: ["b11"] });
    const m2 = removeBranch(m, "b")!;
    expect(Object.keys(m2.topics).sort()).toEqual(["a", "c", "r"]);
    expect(orders(m2, "r")).toEqual([0, 1]);
    expect(ids(m2, "r")).toEqual(["a", "c"]);
  });
  test("the root returns null (caller deletes the map)", () => expect(removeBranch(empty(), "r")).toBeNull());
  test("a missing topic changes nothing", () => {
    const m = build({ r: ["a"] });
    expect(removeBranch(m, "nope")).toBe(m);
  });
});

describe("reparent", () => {
  const m = build({ r: ["a", "b", "c"], a: ["a1"], b: ["b1", "b2"] });
  test("moves under another parent at an index, renumbering both parents", () => {
    const m2 = reparent(m, "b1", "c", 0)!;
    expect(ids(m2, "c")).toEqual(["b1"]);
    expect(ids(m2, "b")).toEqual(["b2"]);
    expect(orders(m2, "b")).toEqual([0]);
    const m3 = reparent(m, "a1", "b", 1)!;
    expect(ids(m3, "b")).toEqual(["b1", "a1", "b2"]);
    expect(orders(m3, "b")).toEqual([0, 1, 2]);
    expect(children(m3, "a")).toEqual([]);
  });
  test("moves within the same parent", () => {
    expect(ids(reparent(m, "a", "r", 2)!, "r")).toEqual(["b", "c", "a"]);
    expect(ids(reparent(m, "c", "r", 0)!, "r")).toEqual(["c", "a", "b"]);
  });
  test("the index is clamped", () => {
    expect(ids(reparent(m, "a1", "c", 99)!, "c")).toEqual(["a1"]);
    expect(ids(reparent(m, "b2", "r", -5)!, "r")[0]).toBe("b2");
  });
  test("refuses cycles, self, the root and missing topics", () => {
    expect(reparent(m, "a", "a1", 0)).toBeNull();
    expect(reparent(m, "a", "a", 0)).toBeNull();
    expect(reparent(m, "r", "a", 0)).toBeNull();
    expect(reparent(m, "a", "zz", 0)).toBeNull();
    expect(reparent(m, "zz", "a", 0)).toBeNull();
  });
});

describe("collapse and visibility", () => {
  const m = build({ r: ["a", "b"], a: ["a1", "a2"], a1: ["a11"] });
  test("collapsing hides the branch and counts it", () => {
    const c = toggleCollapse(m, "a");
    expect(visibleTopics(c).map((t) => t.id)).toEqual(["r", "a", "b"]);
    expect(hiddenCount(c, "a")).toBe(3);
    expect(hiddenCount(m, "a")).toBe(0);
    const open = toggleCollapse(c, "a");
    expect(visibleTopics(open).map((t) => t.id)).toEqual(["r", "a", "a1", "a11", "a2", "b"]);
    expect(open.topics.a).not.toHaveProperty("collapsed");
  });
  test("a leaf cannot collapse", () => expect(toggleCollapse(m, "b")).toBe(m));
  test("visibleTopics is parents-first in sibling order", () => {
    expect(visibleTopics(m).map((t) => t.id)).toEqual(["r", "a", "a1", "a11", "a2", "b"]);
  });
});

describe("branchHue", () => {
  const m = build({ r: ["a", "b", "c"], a: ["a1"], a1: ["a11"] });
  test("first-level branches follow the table, descendants inherit, root is slate", () => {
    expect(branchHue(m, "r")).toBe("slate");
    expect(branchHue(m, "a")).toBe(BRANCH_HUES[0]);
    expect(branchHue(m, "c")).toBe(BRANCH_HUES[2]);
    expect(branchHue(m, "a11")).toBe(BRANCH_HUES[0]);
    expect(BRANCH_HUES).not.toContain("slate");
  });
  test("cycles after nine branches", () => {
    const big = build({ r: Array.from({ length: 11 }, (_, i) => `k${i}`) });
    expect(branchHue(big, "k9")).toBe(BRANCH_HUES[0]);
    expect(branchHue(big, "k10")).toBe(BRANCH_HUES[1]);
  });
  test("a colour override applies to the topic and its descendants", () => {
    const o = { ...m, topics: { ...m.topics, a1: { ...m.topics.a1!, color: "rose" as const } } };
    expect(branchHue(o, "a1")).toBe("rose");
    expect(branchHue(o, "a11")).toBe("rose");
    expect(branchHue(o, "a")).toBe(BRANCH_HUES[0]);
  });
});
