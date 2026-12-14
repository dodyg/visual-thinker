import { describe, expect, test } from "vitest";
import { snap, unionRect } from "./snapping";
import { neighbourGaps, spacingSnap } from "./spacing";

const R = (x: number, y: number, w = 100, h = 50) => ({ x, y, w, h });

describe("snap", () => {
  test("aligns to another item's left edge within 6 screen px and reports a guide", () => {
    const r = snap(R(203, 296), [R(200, 0)], 1);
    expect(r.dx).toBe(-3);
    expect(r.guides).toContainEqual({ axis: "x", position: 200, from: 0, to: 346 });
  });

  test("the threshold shrinks with zoom (6 screen px)", () => {
    // 3 flow units away is 6 screen px at zoom 2: snaps; 3.5 is not.
    expect(snap(R(203, 300), [R(200, 0)], 2).dx).toBe(-3);
    const far = snap(R(203.5, 300), [R(200, 0)], 2);
    expect(far.guides.filter((g) => g.axis === "x")).toHaveLength(0);
  });

  test("centres and right edges are candidates; the closest candidate wins", () => {
    // moving centre 250+... moving x=151 w=100 => centre 201; other centre 200 (x 150 w 100) -> dx -1; its left 150 is 1 away from 151 too
    const r = snap(R(151, 300), [R(150, 0)], 1);
    expect(Math.abs(r.dx)).toBe(1);
    const right = snap(R(298, 300), [R(200, 0)], 1); // moving left 298 vs other right 300
    expect(right.dx).toBe(2);
  });

  test("snaps vertically to top, middle and bottom", () => {
    const r = snap(R(500, 102), [R(0, 100, 50, 50)], 1);
    expect(r.dy).toBe(-2);
    expect(r.guides.some((g) => g.axis === "y" && g.position === 100)).toBe(true);
  });

  test("with nothing nearby each axis snaps to the 8 px grid", () => {
    const r = snap(R(13, 29), [R(1000, 1000)], 1);
    expect(r).toMatchObject({ dx: 3, dy: 3, guides: [] });
    expect(snap(R(13, 29), [], 1, { grid: 10 })).toMatchObject({ dx: -3, dy: 1 });
  });

  test("disabled (Alt held) does nothing", () => {
    expect(snap(R(13, 29), [R(14, 29)], 1, { disabled: true })).toEqual({
      dx: 0,
      dy: 0,
      guides: [],
      markers: [],
    });
  });

  test("merges guides on the same line into one spanning both items", () => {
    const r = snap(R(201, 400), [R(200, 0), R(200, 200)], 1);
    const xs = r.guides.filter((g) => g.axis === "x" && g.position === 200);
    expect(xs).toHaveLength(1);
    expect(xs[0]).toMatchObject({ from: 0, to: 450 });
  });

  test("unionRect covers all rects", () => {
    expect(unionRect([R(0, 0), R(200, 100)])).toEqual({ x: 0, y: 0, w: 300, h: 150 });
  });
});

describe("spacingSnap", () => {
  test("centres the moving rect between two neighbours so both gaps are equal", () => {
    // A: 0..100, B: 300..400, moving 50 wide at x=178 -> gaps 78 and 72 -> dx = -3
    const r = spacingSnap(R(178, 0, 50, 50), [R(0, 0), R(300, 0)], 6);
    expect(r.dx).toBeCloseTo(-3);
    expect(r.markers).toHaveLength(2);
    expect(r.dy).toBeNull();
  });

  test("repeats an existing gap after a pair", () => {
    // A 0..100, B 150..250 (gap 50). Moving should sit at 300 (250 + 50).
    const r = spacingSnap(R(303, 0), [R(0, 0), R(150, 0)], 6);
    expect(r.dx).toBeCloseTo(-3);
    expect(r.markers).toHaveLength(2);
  });

  test("repeats an existing gap before a pair", () => {
    // A 300..400, B 450..550 (gap 50). Moving (100 wide) should end at 250 -> x = 150.
    const r = spacingSnap(R(147, 0), [R(300, 0), R(450, 0)], 6);
    expect(r.dx).toBeCloseTo(3);
  });

  test("works in a column too", () => {
    const r = spacingSnap(R(0, 178, 50, 50), [R(0, 0, 50, 100), R(0, 300, 50, 100)], 6);
    expect(r.dy).toBeCloseTo(-3);
    expect(r.markers.every((m) => m.x1 === m.x2)).toBe(true);
  });

  test("ignores items outside the row, overlapping pairs and out-of-range candidates", () => {
    expect(spacingSnap(R(203, 500), [R(0, 0), R(300, 0)], 6)).toMatchObject({ dx: null, dy: null });
    expect(spacingSnap(R(250, 0), [R(0, 0), R(300, 0)], 6).dx).toBeNull(); // would need a 50 px move
    expect(spacingSnap(R(500, 0), [R(0, 0), R(50, 0)], 6).dx).toBeNull(); // overlapping pair, negative gap
    expect(spacingSnap(R(10, 0), [R(0, 0)], 6)).toMatchObject({ dx: null, dy: null });
  });

  test("snap uses spacing when no alignment applies and reports gap markers", () => {
    const r = snap(R(178, 20, 50, 50), [R(0, 0), R(300, 0)], 1);
    // y aligns with nothing -> spacing handles x, grid handles y
    expect(r.dx).toBeCloseTo(-3);
    expect(r.markers.length).toBeGreaterThan(0);
  });
});

test("distance guides measure nearest facing edges only, including partial overlaps", () => {
  const gaps = neighbourGaps(R(100, 100), [
    R(-100, 100),
    R(-30, 120),
    R(240, 100),
    R(100, 0),
    R(120, 180),
    R(300, 300),
  ]);
  expect(gaps).toEqual([
    { x1: 70, x2: 100, y1: 135, y2: 135 },
    { x1: 200, x2: 240, y1: 125, y2: 125 },
    { x1: 150, x2: 150, y1: 50, y2: 100 },
    { x1: 160, x2: 160, y1: 150, y2: 180 },
  ]);
});
