import { describe, expect, test } from "vitest";
import type { Side } from "@/model/types";
import {
  anchorPoint,
  autoSides,
  connectorPath,
  elbowPoints,
  markerPath,
  outward,
  STUB,
  type Point,
  type Routing,
} from "./connectors";

const src = { x: 0, y: 0, w: 100, h: 50 };
const rect = (x: number, y: number) => ({ x, y, w: 100, h: 50 });

describe("anchorPoint", () => {
  test("is the middle of each side", () => {
    expect(anchorPoint(src, "top")).toEqual({ x: 50, y: 0 });
    expect(anchorPoint(src, "right")).toEqual({ x: 100, y: 25 });
    expect(anchorPoint(src, "bottom")).toEqual({ x: 50, y: 50 });
    expect(anchorPoint(src, "left")).toEqual({ x: 0, y: 25 });
  });
});

describe("autoSides", () => {
  const cases: [string, ReturnType<typeof rect>, [Side, Side]][] = [
    ["target to the right", rect(300, 0), ["right", "left"]],
    ["target to the left", rect(-300, 0), ["left", "right"]],
    ["target below", rect(0, 200), ["bottom", "top"]],
    ["target above", rect(0, -200), ["top", "bottom"]],
    ["target diagonal (below right, wider gap across)", rect(300, 200), ["right", "left"]],
    ["target diagonal (below right, wider gap down)", rect(150, 400), ["bottom", "top"]],
    ["target below but offset sideways", rect(40, 200), ["bottom", "top"]],
  ];
  test.each(cases)("%s", (_name, tgt, expected) => {
    expect(autoSides(src, tgt)).toEqual(expected);
  });

  test("prefers facing sides over a closer pair that points away", () => {
    // Target is far to the right: the source's left side (0,25) is not closer than its right side for any facing pair.
    const [a, b] = autoSides(src, rect(500, 0));
    expect([a, b]).toEqual(["right", "left"]);
  });

  test("overlapping shapes still give a valid, deterministic pair", () => {
    const pair = autoSides(src, rect(40, 10));
    expect(pair).toEqual(autoSides(src, rect(40, 10)));
    expect(["top", "right", "bottom", "left"]).toContain(pair[0]);
    expect(["top", "right", "bottom", "left"]).toContain(pair[1]);
  });

  test("is symmetric for mirrored placements", () => {
    const [a, b] = autoSides(src, rect(300, 0));
    expect(autoSides(rect(300, 0), src)).toEqual([b, a]);
  });
});

const from: Point = { x: 100, y: 25 };
const ROUTINGS: Routing[] = ["straight", "curved", "elbow"];

describe("connectorPath", () => {
  test("straight line", () => {
    const p = connectorPath("straight", from, "right", { x: 300, y: 125 }, "left");
    expect(p.d).toBe("M100 25L300 125");
    expect(p.length).toBeCloseTo(Math.hypot(200, 100), 6);
    expect(p.labelPoint(0)).toEqual(from);
    expect(p.labelPoint(1)).toEqual({ x: 300, y: 125 });
    expect(p.labelPoint(0.5)).toEqual({ x: 200, y: 75 });
    const t = p.tangentAt(0.3);
    expect(t.x).toBeCloseTo(200 / Math.hypot(200, 100), 6);
    expect(t.y).toBeCloseTo(100 / Math.hypot(200, 100), 6);
  });

  test.each(ROUTINGS)("%s: starts and ends exactly on the anchors, with unit tangents", (routing) => {
    const to = { x: 400, y: 160 };
    const p = connectorPath(routing, from, "right", to, "left");
    expect(p.labelPoint(0).x).toBeCloseTo(from.x, 6);
    expect(p.labelPoint(0).y).toBeCloseTo(from.y, 6);
    expect(p.labelPoint(1).x).toBeCloseTo(to.x, 6);
    expect(p.labelPoint(1).y).toBeCloseTo(to.y, 6);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const v = p.tangentAt(t);
      expect(Math.hypot(v.x, v.y)).toBeCloseTo(1, 6);
    }
  });

  test.each(ROUTINGS)("%s: label points advance monotonically along the path", (routing) => {
    const p = connectorPath(routing, from, "right", { x: 400, y: 160 }, "left");
    let travelled = 0;
    let prev = p.labelPoint(0);
    for (let i = 1; i <= 40; i++) {
      const cur = p.labelPoint(i / 40);
      travelled += Math.hypot(cur.x - prev.x, cur.y - prev.y);
      prev = cur;
    }
    // Walking 40 equal steps along the path covers (almost exactly) its length, and the chord can't exceed it.
    expect(travelled).toBeLessThanOrEqual(p.length + 1e-6);
    expect(travelled).toBeGreaterThan(p.length * 0.98);
  });

  test("curved: leaves and enters along the side normals", () => {
    const p = connectorPath("curved", from, "right", { x: 400, y: 160 }, "left");
    expect(p.tangentAt(0).x).toBeCloseTo(1, 3);
    expect(Math.abs(p.tangentAt(0).y)).toBeLessThan(0.05);
    expect(p.tangentAt(1).x).toBeCloseTo(1, 3); // arrives at a left side travelling right
    expect(p.d).toMatchSnapshot();
  });

  test("curved: label point at t=0.5 is the middle of a symmetric S", () => {
    const p = connectorPath("curved", from, "right", { x: 300, y: 125 }, "left");
    const m = p.labelPoint(0.5);
    expect(m.x).toBeCloseTo(200, 3);
    expect(m.y).toBeCloseTo(75, 3);
  });

  describe("elbow", () => {
    test("aligned sides collapse to one straight run", () => {
      const p = connectorPath("elbow", from, "right", { x: 300, y: 25 }, "left");
      expect(p.d).toBe("M100 25L300 25");
    });

    test("leaves and enters perpendicular to the sides with a STUB-long run", () => {
      const to = { x: 400, y: 160 };
      const pts = elbowPoints(from, "right", to, "left");
      expect(pts[0]).toEqual(from);
      // The first and last runs are perpendicular to the sides and at least STUB long (the stub is merged into them).
      expect(pts[1]!.y).toBe(from.y);
      expect(pts[1]!.x - from.x).toBeGreaterThanOrEqual(STUB);
      expect(pts.at(-2)!.y).toBe(to.y);
      expect(to.x - pts.at(-2)!.x).toBeGreaterThanOrEqual(STUB);
      expect(pts.at(-1)).toEqual(to);
      // Every step is axis-aligned.
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]!;
        const b = pts[i]!;
        expect(a.x === b.x || a.y === b.y).toBe(true);
      }
      const p = connectorPath("elbow", from, "right", to, "left");
      expect(p.tangentAt(0)).toEqual({ x: 1, y: 0 });
      expect(p.tangentAt(1)).toEqual({ x: 1, y: 0 });
      expect(p.d).toMatchSnapshot();
    });

    test("bottom to top turns through a horizontal middle run", () => {
      const a = { x: 50, y: 50 };
      const b = { x: 350, y: 300 };
      const pts = elbowPoints(a, "bottom", b, "top");
      expect(pts).toEqual([a, { x: 50, y: 175 }, { x: 350, y: 175 }, b]);
      const p = connectorPath("elbow", a, "bottom", b, "top");
      expect(p.tangentAt(0)).toEqual({ x: 0, y: 1 });
      expect(p.tangentAt(1)).toEqual({ x: 0, y: 1 });
      expect(p.d).toMatchSnapshot();
    });

    test("mixed sides need a single bend", () => {
      const a = { x: 100, y: 25 }; // right side
      const b = { x: 350, y: 300 }; // top side of the target
      expect(elbowPoints(a, "right", b, "top")).toEqual([a, { x: 350, y: 25 }, b]);
      const p = connectorPath("elbow", a, "right", b, "top");
      expect(p.tangentAt(1)).toEqual({ x: 0, y: 1 });
    });

    test("label point at t=0.5 lies on the route", () => {
      const to = { x: 400, y: 160 };
      const pts = elbowPoints(from, "right", to, "left");
      const p = connectorPath("elbow", from, "right", to, "left");
      const m = p.labelPoint(0.5);
      const onRoute = pts.slice(1).some((b, i) => {
        const a = pts[i]!;
        const within = (v: number, lo: number, hi: number) =>
          v >= Math.min(lo, hi) - 3 && v <= Math.max(lo, hi) + 3;
        return (
          within(m.x, a.x, b.x) &&
          within(m.y, a.y, b.y) &&
          (Math.abs(m.x - a.x) < 3 || Math.abs(m.y - a.y) < 3)
        );
      });
      expect(onRoute).toBe(true);
    });

    test("corners are rounded, never beyond half a segment", () => {
      const p = connectorPath("elbow", from, "right", { x: 400, y: 160 }, "left");
      expect(p.d).toContain("Q");
      const tight = connectorPath("elbow", { x: 0, y: 0 }, "right", { x: 40, y: 6 }, "left"); // tiny middle run
      expect(tight.d).toContain("Q");
      expect(Number.isFinite(tight.length)).toBe(true);
    });
  });

  test("a zero-length connector does not produce NaN", () => {
    for (const routing of ROUTINGS) {
      const p = connectorPath(routing, from, "right", from, "left");
      const m = p.labelPoint(0.5);
      expect(Number.isFinite(m.x) && Number.isFinite(m.y)).toBe(true);
      const t = p.tangentAt(0.5);
      expect(Number.isFinite(t.x) && Number.isFinite(t.y)).toBe(true);
    }
  });

  test("outward vectors are unit and opposite on opposite sides", () => {
    expect(outward("left")).toEqual({ x: -1, y: 0 });
    expect(outward("top")).toEqual({ x: 0, y: -1 });
    expect(outward("right").x + outward("left").x).toBe(0);
  });
});

describe("markerPath", () => {
  const tip = { x: 100, y: 50 };

  test("none draws nothing", () => {
    expect(markerPath("none", tip, 0, 2)).toBeNull();
  });

  test.each(["arrow", "triangle", "circle", "diamond"] as const)(
    "%s has its tip on the end point",
    (kind) => {
      const m = markerPath(kind, tip, 0, 2)!;
      expect(m).not.toBeNull();
      if (kind !== "circle") expect(m.d.startsWith("M100 50") || m.d.includes("L100 50")).toBe(true);
      expect(m.d).toMatchSnapshot();
    },
  );

  test("filled flags and insets", () => {
    expect(markerPath("arrow", tip, 0, 2)).toMatchObject({ filled: false, inset: 0 });
    expect(markerPath("triangle", tip, 0, 2)).toMatchObject({ filled: true, inset: 11 });
    expect(markerPath("diamond", tip, 0, 2)!.inset).toBe(11);
    expect(markerPath("circle", tip, 0, 2)!.inset).toBeCloseTo(7.7, 6);
  });

  test("thicker lines get bigger markers", () => {
    expect(markerPath("triangle", tip, 0, 4)!.inset).toBeGreaterThan(
      markerPath("triangle", tip, 0, 1)!.inset,
    );
  });

  test("rotation turns the marker with the line", () => {
    const right = markerPath("triangle", tip, 0, 2)!;
    const down = markerPath("triangle", tip, Math.PI / 2, 2)!;
    expect(right.d).toBe("M100 50L89 55.5L89 44.5Z");
    // Travelling down, the base is above the tip.
    expect(down.d).toBe("M100 50L94.5 39L105.5 39Z");
  });
});

describe("nearestT", () => {
  test("projects a point onto a straight path", () => {
    const p = connectorPath("straight", { x: 0, y: 0 }, "right", { x: 200, y: 0 }, "left");
    expect(p.nearestT({ x: 50, y: 30 })).toBeCloseTo(0.25, 3);
    expect(p.nearestT({ x: -40, y: 5 })).toBeCloseTo(0, 4);
    expect(p.nearestT({ x: 500, y: -5 })).toBeCloseTo(1, 4);
  });

  test.each(ROUTINGS)("%s: the point at t projects back to t", (routing) => {
    const p = connectorPath(routing, { x: 100, y: 25 }, "right", { x: 400, y: 160 }, "left");
    for (const t of [0.1, 0.35, 0.5, 0.8, 0.95]) {
      expect(p.nearestT(p.labelPoint(t))).toBeCloseTo(t, 2);
    }
  });

  test("picks the nearest branch of an elbow and survives off-path points", () => {
    const p = connectorPath("elbow", { x: 100, y: 25 }, "right", { x: 400, y: 160 }, "left");
    const t = p.nearestT({ x: 250, y: 40 });
    expect(t).toBeGreaterThan(0.2);
    expect(t).toBeLessThan(0.8);
    expect(Number.isFinite(p.nearestT({ x: 1e6, y: -1e6 }))).toBe(true);
  });

  test("a zero-length path gives 0", () => {
    const p = connectorPath("straight", { x: 5, y: 5 }, "right", { x: 5, y: 5 }, "left");
    expect(p.nearestT({ x: 9, y: 9 })).toBe(0);
  });
});

describe("bent routes", () => {
  const from = { x: 0, y: 0 };
  const to = { x: 200, y: 100 };
  const via = { x: 60, y: -80 };

  test.each(["straight", "curved"] as const)(
    "a %s route passes through the bend and keeps both ends",
    (routing) => {
      const p = connectorPath(routing, from, "right", to, "left", via);
      expect(p.labelPoint(0)).toEqual(from);
      const end = p.labelPoint(1);
      expect(end.x).toBeCloseTo(to.x);
      expect(end.y).toBeCloseTo(to.y);
      const near = p.labelPoint(p.nearestT(via));
      expect(Math.hypot(near.x - via.x, near.y - via.y)).toBeLessThan(1);
    },
  );

  test("an elbow route moves its middle run to the bend", () => {
    const pts = elbowPoints(from, "right", to, "left", via);
    expect(pts.some((q) => q.x === via.x)).toBe(true);
    expect(pts[0]).toEqual(from);
    expect(pts.at(-1)).toEqual(to);
  });
});
