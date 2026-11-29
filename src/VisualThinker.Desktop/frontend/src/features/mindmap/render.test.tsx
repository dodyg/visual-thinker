import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import { defaultExportOptions } from "@/features/export/exportOptions";
import { toSvg } from "@/features/export/toSvg";
import type { Measurer } from "@/geometry/text";
import { emptyDocState } from "@/model/defaults";
import type { DocState, MindMapItem } from "@/model/types";
import { toFlowEdges, toFlowNodes } from "@/store/flowAdapter";
import { mapBounds, mapLayout, taperedPath } from "./geometry";
import { toggleCollapse } from "./model";

const fake: Measurer = { width: (text, f) => [...text].length * f.sizePx * 0.6 };

const map = (): MindMapItem => ({
  id: "m",
  type: "mindmap",
  x: 500,
  y: 300,
  layout: "balanced",
  rootId: "r",
  topics: {
    r: { id: "r", parentId: null, order: 0, label: [{ t: "Hub" }] },
    a: { id: "a", parentId: "r", order: 0, label: [{ t: "Alpha" }] },
    b: { id: "b", parentId: "r", order: 1, label: [{ t: "Beta" }] },
    a1: { id: "a1", parentId: "a", order: 0, label: [{ t: "Deep" }] },
  },
});

const docWith = (m: MindMapItem): DocState => {
  const d = emptyDocState();
  d.items[m.id] = m;
  d.order.push(m.id);
  return d;
};

beforeAll(() => setMeasurerForTests(fake));
afterAll(() => setMeasurerForTests(null));

describe("flow adapter for mind maps", () => {
  test("one node per visible topic and one edge per branch, at absolute positions", () => {
    const m = map();
    const nodes = toFlowNodes(docWith(m), new Set());
    const edges = toFlowEdges(docWith(m), new Set());
    expect(nodes.map((n) => n.id).sort()).toEqual(["m:a", "m:a1", "m:b", "m:r"]);
    expect(edges).toHaveLength(3);
    const root = nodes.find((n) => n.id === "m:r")!;
    // The map position is the root's centre.
    expect(root.position.x + root.width! / 2).toBeCloseTo(500);
    expect(root.position.y + root.height! / 2).toBeCloseTo(300);
    expect(nodes.filter((n) => n.draggable).map((n) => n.id)).toEqual(["m:r"]);
  });

  test("collapsed branches drop out of the nodes and edges", () => {
    const m = toggleCollapse(map(), "a");
    expect(toFlowNodes(docWith(m), new Set()).map((n) => n.id)).not.toContain("m:a1");
    expect(toFlowEdges(docWith(m), new Set())).toHaveLength(2);
  });

  test("results are reused for an unchanged map and the same selected topic", () => {
    const d = docWith(map());
    const sel = { mapId: "m", topicId: "a" };
    expect(toFlowNodes(d, new Set(), sel)[0]).toBe(toFlowNodes(d, new Set(), sel)[0]);
    expect(toFlowNodes(d, new Set(), sel).find((n) => n.id === "m:a")!.selected).toBe(true);
    expect(toFlowNodes(d, new Set(), sel).find((n) => n.id === "m:b")!.selected).toBe(false);
  });
});

describe("geometry", () => {
  test("layout is memoized per map object", () => {
    const m = map();
    expect(mapLayout(m, fake)).toBe(mapLayout(m, fake));
    expect(mapLayout({ ...m }, fake)).not.toBe(mapLayout(m, fake));
  });
  test("map bounds contain every topic", () => {
    const m = map();
    const b = mapBounds(m, fake);
    expect(b.x).toBeLessThan(500);
    expect(b.x + b.w).toBeGreaterThan(500);
  });
  test("tapered path is a closed shape that starts and ends on the parent and child edges", () => {
    const d = taperedPath({ x: 0, y: 0, w: 100, h: 40 }, { x: 148, y: 60, w: 80, h: 30 }, false);
    expect(d.startsWith("M100 18")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d).toContain("148 74.25");
  });
});

describe("export", () => {
  test("a map is drawn: topic text and branch paths are in the svg, and the bounds cover the map", () => {
    const d = docWith(map());
    const res = toSvg({
      doc: d,
      options: { ...defaultExportOptions(false, "light"), scope: "board" },
      selection: new Set(),
      measurer: fake,
    })!;
    for (const word of ["Hub", "Alpha", "Beta", "Deep"]) expect(res.svg).toContain(word);
    expect((res.svg.match(/<path /g) ?? []).length).toBeGreaterThanOrEqual(3);
    const b = mapBounds(map(), fake);
    expect(res.width).toBeGreaterThanOrEqual(Math.floor(b.w));
  });
});

describe("topic fill pattern", () => {
  test("a patterned topic exports its <pattern>, and unpatterned ones do not", () => {
    const m = map();
    const run = (mm: MindMapItem) =>
      toSvg({
        doc: docWith(mm),
        options: { ...defaultExportOptions(false, "light"), scope: "board" },
        selection: new Set(),
        measurer: fake,
      })!.svg;
    expect(run(m)).not.toContain("<pattern");
    m.topics.a = { ...m.topics.a!, pattern: "dots" };
    const svg = run(m);
    expect(svg).toContain("<pattern");
    expect(svg).toContain("url(#vt-pat-dots");
  });
});
