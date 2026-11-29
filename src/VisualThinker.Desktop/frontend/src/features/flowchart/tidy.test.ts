import ELK from "elkjs/lib/elk.bundled.js";
import { describe, expect, test, vi } from "vitest";
import { DEFAULT_SIZES, defaultShapeStyleFor, emptyDocState } from "@/model/defaults";
import type { DocState, ShapeItem, ShapeKind } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { addConnector } from "@/store/actions/connectors";
import { tidyUp } from "@/store/actions/tidy";
import { computeTidy, tidyTargets } from "./tidy";

const elk = new ELK();
// The app uses the Web Worker; tests use the in-process build.
vi.mock("./elkWorker", () => ({ getElk: () => elk }));

const shape = (id: string, kind: ShapeKind, x: number, y: number): ShapeItem => ({
  id,
  type: "shape",
  kind,
  x,
  y,
  ...DEFAULT_SIZES[kind],
  style: defaultShapeStyleFor(kind),
  label: [],
  autoGrow: true,
});

function sixNodeDoc(): DocState {
  const d = emptyDocState();
  // Deliberately piled up near the origin so the layout has to move them.
  for (const [i, [id, kind]] of (
    [
      ["a", "rectangle"],
      ["b", "diamond"],
      ["c", "rectangle"],
      ["d", "rectangle"],
      ["e", "rectangle"],
      ["f", "rectangle"],
    ] as const
  ).entries()) {
    d.items[id] = shape(id, kind, i * 10, i * 5);
    d.order.push(id);
  }
  return d;
}

const EDGES: [string, string][] = [
  ["a", "b"],
  ["b", "c"],
  ["b", "d"],
  ["c", "e"],
  ["d", "e"],
  ["e", "f"],
];

function withEdges(d: DocState): DocState {
  EDGES.forEach(([s, t], i) => {
    const id = `k${i}`;
    d.items[id] = {
      id,
      type: "connector",
      source: { itemId: s },
      target: { itemId: t },
      routing: "elbow",
      start: "none",
      end: "arrow",
      stroke: { hue: "slate", tone: "strong" } as never,
      strokeWidth: 2,
      strokeStyle: "solid",
    } as never;
    d.order.push(id);
  });
  return d;
}

describe("tidyTargets", () => {
  test("one selected shape expands to its whole connected chart", () => {
    const d = withEdges(sixNodeDoc());
    expect(tidyTargets(d, ["a"]).sort()).toEqual(["a", "b", "c", "d", "e", "f"]);
  });
  test("several selected shapes stay as selected", () => {
    const d = withEdges(sixNodeDoc());
    expect(tidyTargets(d, ["a", "c"]).sort()).toEqual(["a", "c"]);
  });
});

describe("computeTidy", () => {
  test("a 6-node graph with a diamond is laid out in non-overlapping layers, top-left kept", async () => {
    const d = withEdges(sixNodeDoc());
    const ids = ["a", "b", "c", "d", "e", "f"];
    const pos = await computeTidy(elk, d, ids, "DOWN");
    const rect = (id: string) => ({
      ...pos[id]!,
      w: (d.items[id] as ShapeItem).w,
      h: (d.items[id] as ShapeItem).h,
    });
    for (const a of ids)
      for (const b of ids) {
        if (a >= b) continue;
        const r = rect(a);
        const s = rect(b);
        const apart = r.x + r.w <= s.x || s.x + s.w <= r.x || r.y + r.h <= s.y || s.y + s.h <= r.y;
        expect(apart, `${a} vs ${b}`).toBe(true);
      }
    expect(pos.a!.y).toBeLessThan(pos.b!.y);
    expect(pos.b!.y).toBeLessThan(pos.c!.y);
    expect(pos.e!.y).toBeLessThan(pos.f!.y);
    expect(Math.min(...ids.map((i) => pos[i]!.x))).toBe(0);
    expect(Math.min(...ids.map((i) => pos[i]!.y))).toBe(0);
  });

  test("RIGHT lays layers out left to right", async () => {
    const d = withEdges(sixNodeDoc());
    const pos = await computeTidy(elk, d, ["a", "b", "c", "d", "e", "f"], "RIGHT");
    expect(pos.a!.x).toBeLessThan(pos.b!.x);
    expect(pos.b!.x).toBeLessThan(pos.e!.x);
  });
});

describe("tidyUp action", () => {
  test("moves the chart and one undo restores every position", async () => {
    useBoardStore.setState({ doc: sixNodeDoc() } as never);
    for (const [s, t] of EDGES) addConnector({ itemId: s }, { itemId: t });
    const positions = () =>
      Object.fromEntries(
        Object.entries(useBoardStore.getState().doc.items).map(([k, v]) => [k, "x" in v ? [v.x, v.y] : null]),
      );
    const before = positions();
    useUiStore.getState().setSelection(["a"]);
    await tidyUp();
    expect(positions()).not.toEqual(before);
    await useBoardStore.getState().undo();
    expect(positions()).toEqual(before);
  });
});
