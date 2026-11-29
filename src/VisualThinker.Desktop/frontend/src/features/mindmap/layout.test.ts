import { describe, expect, test } from "vitest";
import type { Rect } from "@/geometry/bounds";
import type { Measurer } from "@/geometry/text";
import type { Id, MindMapItem } from "@/model/types";
import { toggleCollapse } from "./model";
import { COLUMN_GAP, layoutMindMap } from "./layout";

const fake: Measurer = { width: (text, f) => [...text].length * f.sizePx * 0.6 };

/** A deterministic map of `n` topics (root included): first-level branches with uneven subtrees. */
function bigMap(n: number, layout: MindMapItem["layout"]): MindMapItem {
  const topics: MindMapItem["topics"] = {
    r: { id: "r", parentId: null, order: 0, label: [{ t: "Central topic" }] },
  };
  const orderOf = new Map<Id, number>();
  const ids: Id[] = ["r"];
  for (let i = 1; i < n; i++) {
    // Parent choice: first 6 topics hang off the root, later ones off earlier ones, in a repeatable pattern.
    const parent = i <= 6 ? "r" : ids[1 + ((i * 7) % (ids.length - 1))]!;
    const id = `t${i}`;
    const order = orderOf.get(parent) ?? 0;
    orderOf.set(parent, order + 1);
    topics[id] = { id, parentId: parent, order, label: [{ t: `Topic number ${i} ${"x".repeat(i % 9)}` }] };
    ids.push(id);
  }
  return { id: "m", type: "mindmap", x: 0, y: 0, layout, rootId: "r", topics };
}

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function assertNoOverlap(rects: Map<Id, Rect>) {
  const all = [...rects.entries()];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++)
      expect(overlaps(all[i]![1], all[j]![1]), `${all[i]![0]} / ${all[j]![0]}`).toBe(false);
}

describe("layoutMindMap", () => {
  for (const layout of ["balanced", "right", "down"] as const)
    test(`${layout}: a 50-topic map has no overlapping rects and the root is centred on the origin`, () => {
      const map = bigMap(50, layout);
      const rects = layoutMindMap(map, fake);
      expect(rects.size).toBe(50);
      assertNoOverlap(rects);
      const r = rects.get("r")!;
      expect(r.x + r.w / 2).toBeCloseTo(0);
      expect(r.y + r.h / 2).toBeCloseTo(0);
    });

  test("is deterministic", () => {
    const map = bigMap(50, "balanced");
    expect([...layoutMindMap(map, fake)]).toEqual([...layoutMindMap(map, fake)]);
  });

  test("right: children sit to the right of their parent, a column gap apart at least", () => {
    const map = bigMap(30, "right");
    const rects = layoutMindMap(map, fake);
    for (const t of Object.values(map.topics)) {
      if (!t.parentId) continue;
      const p = rects.get(t.parentId)!;
      expect(rects.get(t.id)!.x).toBeGreaterThanOrEqual(p.x + p.w + COLUMN_GAP - 0.001);
    }
  });

  test("down: children sit below their parent", () => {
    const map = bigMap(30, "down");
    const rects = layoutMindMap(map, fake);
    for (const t of Object.values(map.topics)) {
      if (!t.parentId) continue;
      const p = rects.get(t.parentId)!;
      expect(rects.get(t.id)!.y).toBeGreaterThanOrEqual(p.y + p.h + COLUMN_GAP - 0.001);
    }
  });

  test("balanced: both sides are used and their heights differ by at most the tallest first-level subtree", () => {
    const map = bigMap(50, "balanced");
    const rects = layoutMindMap(map, fake);
    const firstLevel = Object.values(map.topics).filter((t) => t.parentId === "r");
    const topOf = (id: Id): Id => (map.topics[id]!.parentId === "r" ? id : topOf(map.topics[id]!.parentId!));
    const sideOf = (id: Id) => (rects.get(id)!.x < 0 ? "left" : "right");
    const span = { left: [Infinity, -Infinity], right: [Infinity, -Infinity] } as Record<string, number[]>;
    const branchSpan = new Map<Id, number[]>();
    for (const t of Object.values(map.topics)) {
      if (t.id === "r") continue;
      const r = rects.get(t.id)!;
      const s = span[sideOf(t.id)]!;
      s[0] = Math.min(s[0]!, r.y);
      s[1] = Math.max(s[1]!, r.y + r.h);
      const b = branchSpan.get(topOf(t.id)) ?? [Infinity, -Infinity];
      branchSpan.set(topOf(t.id), [Math.min(b[0]!, r.y), Math.max(b[1]!, r.y + r.h)]);
    }
    expect(span.left![0]).toBeLessThan(Infinity);
    expect(span.right![0]).toBeLessThan(Infinity);
    const heightL = span.left![1]! - span.left![0]!;
    const heightR = span.right![1]! - span.right![0]!;
    const tallest = Math.max(...firstLevel.map((t) => branchSpan.get(t.id)![1]! - branchSpan.get(t.id)![0]!));
    expect(Math.abs(heightL - heightR)).toBeLessThanOrEqual(tallest);
    // A branch's whole subtree is on one side.
    for (const t of Object.values(map.topics))
      if (t.id !== "r") expect(sideOf(t.id)).toBe(sideOf(topOf(t.id)));
  });

  test("collapsed branches are excluded", () => {
    const map = toggleCollapse(bigMap(20, "right"), "t1");
    const rects = layoutMindMap(map, fake);
    expect(rects.has("t1")).toBe(true);
    for (const t of Object.values(map.topics)) {
      let p = t.parentId;
      while (p) {
        if (p === "t1") expect(rects.has(t.id)).toBe(false);
        p = map.topics[p]!.parentId;
      }
    }
    expect(rects.size).toBeLessThan(20);
  });

  test("a lone root is a single rect at the origin; an empty label still gets a size", () => {
    const map: MindMapItem = { ...bigMap(1, "balanced") };
    map.topics = { r: { id: "r", parentId: null, order: 0, label: [] } };
    const rects = layoutMindMap(map, fake);
    expect(rects.size).toBe(1);
    const r = rects.get("r")!;
    expect(r.w).toBeGreaterThan(0);
    expect(r.h).toBeGreaterThan(0);
  });
});

describe("topic icon", () => {
  test("an icon widens its topic by the icon and gap, and text style can make it taller", () => {
    const m = bigMap(3, "right");
    const plain = layoutMindMap(m, fake).get("t1")!;
    const withIcon = layoutMindMap(
      { ...m, topics: { ...m.topics, t1: { ...m.topics.t1!, icon: "lightbulb" } } },
      fake,
    ).get("t1")!;
    expect(withIcon.w).toBeGreaterThan(plain.w);
    const tall = layoutMindMap(
      { ...m, topics: { ...m.topics, t1: { ...m.topics.t1!, label: [{ t: "a\nb" }] } } },
      fake,
    ).get("t1")!;
    expect(tall.h).toBeGreaterThan(plain.h);
  });
});

describe("topic shape", () => {
  test("defaults follow the level and an override changes the padding", () => {
    const m = bigMap(3, "right");
    const base = layoutMindMap(m, fake).get("t1")!;
    const plain = layoutMindMap({ ...m, topics: { ...m.topics, t1: { ...m.topics.t1!, shape: "plain" } } }, fake).get("t1")!;
    expect(plain.w).toBeLessThan(base.w);
    expect(plain.h).toBeLessThan(base.h);
  });
});

describe("balancedVertical layout", () => {
  test("branches go above and below the root without overlapping", () => {
    const m = bigMap(30, "balancedVertical");
    const rects = layoutMindMap(m, fake);
    const root = rects.get("r")!;
    const all = [...rects.entries()].filter(([id]) => id !== "r");
    expect(all.some(([, r]) => r.y + r.h <= root.y)).toBe(true);
    expect(all.some(([, r]) => r.y >= root.y + root.h)).toBe(true);
    const list = [...rects.values()];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) expect(overlaps(list[i]!, list[j]!)).toBe(false);
  });
});
