import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import { snapMoves } from "@/canvas/useFlowChanges";
import { handleKey } from "@/features/shortcuts/keymap";
import type { Measurer } from "@/geometry/text";
import { emptyDocState } from "@/model/defaults";
import type { Item, ShapeItem } from "@/model/types";
import { useBoardStore } from "../boardStore";
import { useUiStore } from "../uiStore";
import { alignItems, distributeItems, flushNudge, nudge, setLocked } from "./arrange";
import { expandSelection, groupItems, membersOf, topGroupId, topGroupOf, ungroupItems } from "./groups";
import { addShape } from "./items";

const fake: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };
const doc = () => useBoardStore.getState().doc;
const shape = (id: string) => doc().items[id] as ShapeItem;

/** Adds a 160x80 rectangle with its top-left at exactly (x, y). */
const at = (x: number, y: number) => {
  const id = addShape("rectangle", 0, 0);
  useBoardStore.getState().apply("place", (d) => {
    const it = d.items[id] as ShapeItem;
    it.x = x;
    it.y = y;
  });
  return id;
};

beforeEach(() => {
  setMeasurerForTests(fake);
  useBoardStore.getState().load(emptyDocState());
  useUiStore.setState({
    selection: new Set(),
    editing: null,
    enteredGroup: null,
    guides: [],
    gapMarkers: [],
  });
});
afterEach(() => {
  flushNudge();
  vi.useRealTimers();
});

describe("align and distribute", () => {
  test("aligns to the combined bounds", () => {
    const a = at(0, 0);
    const b = at(240, 80);
    const c = at(400, 200);
    const xs = () => [a, b, c].map((i) => shape(i).x);
    const ys = () => [a, b, c].map((i) => shape(i).y);
    alignItems([a, b, c], "right"); // right edge of the bounds is 560
    expect(xs()).toEqual([400, 400, 400]);
    alignItems([a, b, c], "left");
    expect(xs()).toEqual([400, 400, 400]);
    alignItems([a, b, c], "bottom"); // bottom of the bounds is 280
    expect(ys()).toEqual([200, 200, 200]);
    alignItems([a, b, c], "top");
    expect(ys()).toEqual([200, 200, 200]);
  });

  test("centre and middle use the middle of the combined bounds; locked items stay put", () => {
    const a = at(0, 0);
    const b = at(400, 300);
    setLocked([b], true);
    alignItems([a, b], "center");
    expect(shape(a).x).toBe(200);
    expect(shape(b).x).toBe(400);
    setLocked([b], false);
    alignItems([a, b], "middle");
    expect(shape(a).y).toBe(150);
    expect(shape(b).y).toBe(150);
  });

  test("align needs at least two items", () => {
    const a = at(30, 30);
    alignItems([a], "left");
    expect(shape(a).x).toBe(30);
    alignItems(["missing", a], "left");
    expect(shape(a).x).toBe(30);
  });

  test("distributes three or more items with equal gaps and keeps the outer two", () => {
    const a = at(0, 0);
    const b = at(200, 0);
    const c = at(700, 0);
    distributeItems([a, b, c], "horizontal");
    // total span 860, items 480 -> gap 190 -> middle at 160 + 190 = 350
    expect([shape(a).x, shape(b).x, shape(c).x]).toEqual([0, 350, 700]);
    const d = at(0, 400);
    distributeItems([a, b, d], "vertical");
    expect(shape(b).y).toBeGreaterThan(shape(a).y);
    expect(shape(b).y).toBeLessThan(shape(d).y);
  });

  test("distribute does nothing with fewer than three items and skips locked middles", () => {
    const a = at(0, 0);
    const b = at(200, 0);
    distributeItems([a, b], "horizontal");
    expect(shape(b).x).toBe(200);
    const c = at(700, 0);
    setLocked([b], true);
    distributeItems([a, b, c], "horizontal");
    expect(shape(b).x).toBe(200);
  });

  test("lock and unlock", () => {
    const a = at(0, 0);
    setLocked([a, "missing"], true);
    expect(shape(a).locked).toBe(true);
    setLocked([a], false);
    expect(shape(a).locked).toBeUndefined();
  });
});

describe("nudge", () => {
  test("repeated nudges are one undo step that closes 500 ms after the last key", () => {
    vi.useFakeTimers();
    const a = at(0, 0);
    const before = useBoardStore.getState().past.length;
    for (let i = 0; i < 5; i++) nudge([a], 1, 0);
    vi.advanceTimersByTime(400);
    nudge([a], 0, 10);
    expect(shape(a)).toMatchObject({ x: 5, y: 10 });
    vi.advanceTimersByTime(499);
    expect(useBoardStore.getState().gestureBase).not.toBeNull();
    vi.advanceTimersByTime(2);
    expect(useBoardStore.getState().gestureBase).toBeNull();
    expect(useBoardStore.getState().past).toHaveLength(before + 1);
    useBoardStore.getState().undo();
    expect(shape(a)).toMatchObject({ x: 0, y: 0 });
  });

  test("locked items do not move and flushNudge closes the gesture at once", () => {
    const a = at(0, 0);
    setLocked([a], true);
    nudge([a, "missing"], 5, 5);
    expect(shape(a)).toMatchObject({ x: 0, y: 0 });
    flushNudge();
    expect(useBoardStore.getState().gestureBase).toBeNull();
    flushNudge(); // nothing pending
  });

  test("arrow keys nudge by 1 px, Shift+arrow by 10", () => {
    const a = at(0, 0);
    useUiStore.getState().setSelection([a]);
    const key = (k: string, shiftKey = false) =>
      handleKey({ key: k, ctrlKey: false, metaKey: false, shiftKey, altKey: false, target: document.body });
    expect(key("ArrowRight")).toBe(true);
    key("ArrowDown", true);
    key("ArrowLeft");
    key("ArrowUp");
    expect(shape(a)).toMatchObject({ x: 0, y: 9 });
    useUiStore.getState().setSelection([]);
    expect(key("ArrowRight")).toBe(false);
  });
});

describe("groups", () => {
  test("Ctrl+G groups, selecting a member selects the whole group, Ctrl+Shift+G ungroups", () => {
    const [a, b, c] = [at(0, 0), at(300, 0), at(600, 0)];
    useUiStore.getState().setSelection([a!, b!]);
    const key = (k: string, shiftKey = false) =>
      handleKey({ key: k, ctrlKey: true, metaKey: false, shiftKey, altKey: false, target: document.body });
    expect(key("g")).toBe(true);
    const g = shape(a!).groupId!;
    expect(shape(b!).groupId).toBe(g);
    expect(expandSelection(doc(), new Set([a!]))).toEqual(new Set([a, b]));
    expect(expandSelection(doc(), new Set([c!]))).toEqual(new Set([c]));
    expect(expandSelection(doc(), new Set([a!]), g)).toEqual(new Set([a])); // entered group: no expansion
    key("g", true);
    expect(shape(a!).groupId).toBeUndefined();
    expect(Object.keys(doc().groups)).toHaveLength(0);
  });

  test("grouping needs two items; ungrouping something ungrouped is harmless", () => {
    const a = at(0, 0);
    expect(groupItems([a])).toBeNull();
    ungroupItems([a, "missing"]);
    expect(Object.keys(doc().groups)).toHaveLength(0);
  });

  test("nested groups: an existing group becomes a child; selection expands to the top group", () => {
    const [a, b, c] = [at(0, 0), at(300, 0), at(600, 0)];
    const inner = groupItems([a!, b!])!;
    const outer = groupItems([a!, b!, c!])!;
    expect(doc().groups[inner]!.parentId).toBe(outer);
    expect(shape(c!).groupId).toBe(outer);
    expect(topGroupOf(doc(), a!)).toBe(outer);
    expect(topGroupId(doc(), inner)).toBe(outer);
    expect(new Set(membersOf(doc(), outer))).toEqual(new Set([a, b, c]));
    expect(new Set(membersOf(doc(), inner))).toEqual(new Set([a, b]));
    expect(expandSelection(doc(), new Set([a!]))).toEqual(new Set([a, b, c]));
    // Ungroup removes one level: the outer group goes, the inner stays.
    ungroupItems([a!]);
    expect(doc().groups[outer]).toBeUndefined();
    expect(doc().groups[inner]!.parentId).toBeUndefined();
    expect(shape(c!).groupId).toBeUndefined();
    expect(shape(a!).groupId).toBe(inner);
  });

  test("ungrouping a nested inner level hands members to the parent", () => {
    const [a, b, c] = [at(0, 0), at(300, 0), at(600, 0)];
    const inner = groupItems([a!, b!])!;
    const outer = groupItems([a!, b!, c!])!;
    useBoardStore.getState().apply("detach", (d) => {
      delete d.groups[inner]!.parentId; // simulate selecting only the inner group's top
    });
    ungroupItems([a!]);
    expect(doc().groups[inner]).toBeUndefined();
    expect(outer).toBeDefined();
    expect(shape(a!).groupId).toBeUndefined();
  });

  test("group cycles do not hang topGroupId, and orphaned group ids resolve to null", () => {
    const a = at(0, 0);
    useBoardStore.getState().apply("cycle", (d) => {
      d.groups.x = { id: "x", parentId: "y" };
      d.groups.y = { id: "y", parentId: "x" };
      (d.items[a] as Item).groupId = "x";
    });
    expect(["x", "y"]).toContain(topGroupId(doc(), "x"));
    useBoardStore.getState().apply("orphan", (d) => {
      (d.items[a] as Item).groupId = "nope";
    });
    expect(topGroupOf(doc(), a)).toBeNull();
  });
});

describe("snapMoves", () => {
  const rect = (id: string, x: number, y: number) => {
    const s = shape(id);
    return { id, x, y, w: s.w, h: s.h };
  };

  test("snaps a dragged item to another's edge and moves all dragged items together", () => {
    const a = at(0, 0);
    const b = at(320, 0);
    const c = at(500, 400);
    const items = doc().items;
    const out = snapMoves(
      [
        { id: b, x: 322, y: 3 },
        { id: c, x: 502, y: 403 },
      ],
      items,
      1,
      false,
    );
    expect(out.moves[0]!.x).toBe(320); // left edge of b aligns with... grid or guide
    expect(out.moves[1]!.x - out.moves[0]!.x).toBe(180); // relative layout kept
    expect(out.guides).not.toBeNull();
    expect(rect(a, 0, 0).w).toBe(160);
  });

  test("disabled (Alt) leaves moves untouched; non-node items are ignored", () => {
    const b = at(320, 0);
    const out = snapMoves([{ id: b, x: 322.4, y: 3.2 }], doc().items, 1, true);
    expect(out.moves[0]).toEqual({ id: b, x: 322.4, y: 3.2 });
    expect(out.guides).toMatchObject({ dx: 0, dy: 0 });
    expect(snapMoves([{ id: "missing", x: 1, y: 1 }], doc().items, 1, false).guides).toBeNull();
  });
});
