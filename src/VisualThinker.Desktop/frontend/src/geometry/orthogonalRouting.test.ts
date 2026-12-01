import { expect, test } from "vitest";
import type { Rect } from "./bounds";
import { layoutConnector } from "./connectorLayout";
import type { ConnectorPath } from "./connectors";

const spec = {
  routing: "elbow",
  source: { side: "right" },
  target: { side: "left" },
  strokeWidth: 3,
  start: "diamond",
  end: "triangle",
} as const;
const source = { x: 0, y: 0, w: 80, h: 60 };
const target = { ...source, x: 520 };

function clears(path: ConnectorPath, boxes: Rect[]) {
  for (let n = 0; n <= Math.ceil(path.length); n++) {
    const p = path.labelPoint(n / Math.ceil(path.length));
    if (boxes.some((r) => p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h)) return false;
  }
  return true;
}

test("detours around staggered and overlapping obstacles with labels and filled markers on the same route", () => {
  const obstacles = [
    { x: 140, y: -130, w: 65, h: 172 },
    { x: 175, y: -90, w: 45, h: 140 },
    { x: 270, y: 20, w: 80, h: 155 },
    { x: 370, y: -145, w: 60, h: 168 },
  ];
  const layout = layoutConnector(spec, source, target, obstacles);
  expect(clears(layout.full, [source, target, ...obstacles])).toBe(true);
  expect(clears(layout.line, obstacles)).toBe(true);
  expect(layout.fromSide).toBe("right");
  expect(layout.toSide).toBe("left");
  expect(layout.line.length).toBeCloseTo(
    layout.full.length - layout.startMarker!.inset - layout.endMarker!.inset,
    1,
  );
  expect(layoutConnector(spec, source, target, obstacles.toReversed()).full.d).toBe(layout.full.d);
});

test("reduces clearance when an obstacle is close to a pinned port", () => {
  const wall = { x: 83, y: -100, w: 60, h: 200 };
  const layout = layoutConnector(spec, source, target, [wall]);
  expect(layout.from).toEqual({ x: 80, y: 30 });
  expect(clears(layout.full, [wall, source, target])).toBe(true);
});

test("an obstructed automatic port can change sides", () => {
  const wall = { x: 75, y: -5, w: 50, h: 70 };
  const layout = layoutConnector({ ...spec, source: {} }, source, target, [wall]);
  expect(layout.fromSide).not.toBe("right");
  expect(clears(layout.full, [wall, source, target])).toBe(true);
});

test("blocked pinned ports still draw a finite attached connector", () => {
  const layout = layoutConnector(spec, source, target, [{ x: -50, y: -50, w: 700, h: 500 }]);
  expect(layout.fromSide).toBe("right");
  expect(layout.full.labelPoint(1)).toEqual(layout.to);
  expect(layout.full.d).not.toMatch(/NaN|Infinity/);
});
