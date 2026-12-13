// Connector geometry (P2-01): anchors, automatic side choice, paths with point/tangent lookup, and end markers.
// Pure: no React, no store. React Flow's path helpers only give a path's midpoint, but labels sit at any t along the
// line and markers need the line's direction, so the paths are built here from exact segments.
import type { Rect } from "@/geometry/bounds";
import type { EndMarker, Side } from "@/model/types";

export interface Point {
  x: number;
  y: number;
}

export type Routing = "straight" | "curved" | "elbow";

/** Length of the straight run that leaves and enters a shape perpendicular to its side (elbow routes). */
export const STUB = 16;
/** Corner radius of elbow routes. */
export const ELBOW_RADIUS = 8;

const SIDES: readonly Side[] = ["right", "left", "bottom", "top"]; // horizontal first: wins ties

/** Unit vector pointing away from the shape at a side. */
export function outward(side: Side): Point {
  switch (side) {
    case "top":
      return { x: 0, y: -1 };
    case "bottom":
      return { x: 0, y: 1 };
    case "left":
      return { x: -1, y: 0 };
    case "right":
      return { x: 1, y: 0 };
  }
}

/** The connection point at the middle of a side. */
export function anchorPoint(rect: Rect, side: Side): Point {
  switch (side) {
    case "top":
      return { x: rect.x + rect.w / 2, y: rect.y };
    case "bottom":
      return { x: rect.x + rect.w / 2, y: rect.y + rect.h };
    case "left":
      return { x: rect.x, y: rect.y + rect.h / 2 };
    case "right":
      return { x: rect.x + rect.w, y: rect.y + rect.h / 2 };
  }
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Does a connector leaving `from` through `side` head towards `other` (rather than back through the shape)? */
export function faces(from: Point, side: Side, other: Point): boolean {
  const o = outward(side);
  return (other.x - from.x) * o.x + (other.y - from.y) * o.y > 0;
}

/**
 * Picks the side pair whose anchors are closest, preferring pairs where both ends face each other. A pair with an end
 * that points away from the other anchor is only chosen when no facing pair exists (for example overlapping shapes).
 * A pinned side is kept and only the other end is chosen.
 */
export function autoSides(src: Rect, tgt: Rect, pinned: { source?: Side; target?: Side } = {}): [Side, Side] {
  let best: [Side, Side] = [pinned.source ?? "right", pinned.target ?? "left"];
  let bestScore = Infinity;
  for (const a of pinned.source ? [pinned.source] : SIDES) {
    for (const b of pinned.target ? [pinned.target] : SIDES) {
      const pa = anchorPoint(src, a);
      const pb = anchorPoint(tgt, b);
      const score = dist(pa, pb) + (faces(pa, a, pb) ? 0 : 1e6) + (faces(pb, b, pa) ? 0 : 1e6);
      if (score < bestScore - 1e-9) {
        bestScore = score;
        best = [a, b];
      }
    }
  }
  return best;
}

// ---- paths -------------------------------------------------------------------------------------------------------

type Segment =
  | { kind: "L"; a: Point; b: Point }
  | { kind: "Q"; a: Point; c: Point; b: Point }
  | { kind: "C"; a: Point; c1: Point; c2: Point; b: Point };

const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

function at(s: Segment, t: number): Point {
  switch (s.kind) {
    case "L":
      return lerp(s.a, s.b, t);
    case "Q":
      return lerp(lerp(s.a, s.c, t), lerp(s.c, s.b, t), t);
    case "C": {
      const ab = lerp(s.a, s.c1, t);
      const bc = lerp(s.c1, s.c2, t);
      const cd = lerp(s.c2, s.b, t);
      return lerp(lerp(ab, bc, t), lerp(bc, cd, t), t);
    }
  }
}

function derivative(s: Segment, t: number): Point {
  switch (s.kind) {
    case "L":
      return { x: s.b.x - s.a.x, y: s.b.y - s.a.y };
    case "Q": {
      const u = 1 - t;
      return {
        x: 2 * u * (s.c.x - s.a.x) + 2 * t * (s.b.x - s.c.x),
        y: 2 * u * (s.c.y - s.a.y) + 2 * t * (s.b.y - s.c.y),
      };
    }
    case "C": {
      const u = 1 - t;
      return {
        x: 3 * u * u * (s.c1.x - s.a.x) + 6 * u * t * (s.c2.x - s.c1.x) + 3 * t * t * (s.b.x - s.c2.x),
        y: 3 * u * u * (s.c1.y - s.a.y) + 6 * u * t * (s.c2.y - s.c1.y) + 3 * t * t * (s.b.y - s.c2.y),
      };
    }
  }
}

const STEPS = 48;

function lengthOf(s: Segment): number {
  if (s.kind === "L") return dist(s.a, s.b);
  let len = 0;
  let prev = s.a;
  for (let i = 1; i <= STEPS; i++) {
    const p = at(s, i / STEPS);
    len += dist(prev, p);
    prev = p;
  }
  return len;
}

const r2 = (n: number) => String(Math.round(n * 100) / 100);
const pt = (p: Point) => `${r2(p.x)} ${r2(p.y)}`;

function pathData(segments: readonly Segment[]): string {
  const first = segments[0];
  if (!first) return "";
  const parts = [`M${pt(first.a)}`];
  for (const s of segments) {
    if (s.kind === "L") parts.push(`L${pt(s.b)}`);
    else if (s.kind === "Q") parts.push(`Q${pt(s.c)} ${pt(s.b)}`);
    else parts.push(`C${pt(s.c1)} ${pt(s.c2)} ${pt(s.b)}`);
  }
  return parts.join("");
}

export interface ConnectorPath {
  /** SVG path data. */
  d: string;
  /** The same route with distances removed from the ends for filled markers. */
  trim(start: number, end: number): ConnectorPath;
  /** Total length in px. */
  length: number;
  /** The point at fraction `t` (0..1) of the path's length. */
  labelPoint(t: number): Point;
  /** Unit direction of travel (from source to target) at fraction `t`. */
  tangentAt(t: number): Point;
  /** The fraction (0..1) of the route nearest to `p`: 64 samples, then a local refinement. */
  nearestT(p: Point): number;
}

function build(segments: Segment[]): ConnectorPath {
  const lengths = segments.map(lengthOf);
  const total = lengths.reduce((a, b) => a + b, 0);

  // Finds the segment holding fraction t of the length and the local parameter inside it.
  const locate = (t: number): { s: Segment; u: number } => {
    const target = Math.min(1, Math.max(0, t)) * total;
    let walked = 0;
    for (let i = 0; i < segments.length; i++) {
      const len = lengths[i]!;
      if (target <= walked + len || i === segments.length - 1) {
        const s = segments[i]!;
        if (s.kind === "L" || len === 0) return { s, u: len === 0 ? 0 : (target - walked) / len };
        // Curves: invert arc length by sampling, then interpolate inside the sample.
        let acc = walked;
        let prev = s.a;
        for (let k = 1; k <= STEPS; k++) {
          const p = at(s, k / STEPS);
          const step = dist(prev, p);
          if (target <= acc + step || k === STEPS) {
            const f = step === 0 ? 0 : Math.min(1, Math.max(0, (target - acc) / step));
            return { s, u: (k - 1 + f) / STEPS };
          }
          acc += step;
          prev = p;
        }
      }
      walked += len;
    }
    const last = segments[segments.length - 1]!;
    return { s: last, u: 1 };
  };

  const nearestT = (p: Point): number => {
    if (segments.length === 0 || total === 0) return 0;
    const d2 = (t: number) => {
      const q = point(t);
      return (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    };
    const N = 64;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i <= N; i++) {
      const dd = d2(i / N);
      if (dd < bestD) {
        bestD = dd;
        best = i / N;
      }
    }
    // Refine inside the two neighbouring samples by repeated halving of the bracket.
    let lo = Math.max(0, best - 1 / N);
    let hi = Math.min(1, best + 1 / N);
    for (let i = 0; i < 20; i++) {
      const m1 = lo + (hi - lo) / 3;
      const m2 = hi - (hi - lo) / 3;
      if (d2(m1) < d2(m2)) hi = m2;
      else lo = m1;
    }
    return (lo + hi) / 2;
  };

  const point = (t: number): Point => {
    const { s, u } = locate(t);
    return at(s, u);
  };

  return {
    trim(start, end) {
      if ((!start && !end) || !total) return build(segments);
      const first = locate(Math.min(1, start / total));
      const last = locate(Math.max(start / total, 1 - end / total));
      const i = segments.indexOf(first.s);
      const j = segments.indexOf(last.s);
      const slice = segments.slice(i, j + 1).map((s, k): Segment => {
        const u = k === 0 ? first.u : 0;
        const v = i + k === j ? last.u : 1;
        if (u === 0 && v === 1) return s;
        const a = at(s, u);
        const b = at(s, v);
        if (s.kind === "L") return { kind: "L", a, b };
        // Reparameterizing a Bezier scales its endpoint derivatives by the retained interval.
        const scale = (v - u) / (s.kind === "Q" ? 2 : 3);
        const d = derivative(s, u);
        const control = { x: a.x + d.x * scale, y: a.y + d.y * scale };
        if (s.kind === "Q") return { kind: "Q", a, c: control, b };
        const e = derivative(s, v);
        return { kind: "C", a, c1: control, c2: { x: b.x - e.x * scale, y: b.y - e.y * scale }, b };
      });
      return build(slice);
    },
    nearestT,
    d: pathData(segments),
    length: total,
    labelPoint(t) {
      if (segments.length === 0) return { x: 0, y: 0 };
      const { s, u } = locate(t);
      return at(s, u);
    },
    tangentAt(t) {
      if (segments.length === 0) return { x: 1, y: 0 };
      const { s, u } = locate(t);
      let v = derivative(s, u);
      // A curve with a zero derivative at an end (coincident control point): look slightly inside.
      if (Math.hypot(v.x, v.y) < 1e-9) v = derivative(s, u === 0 ? 0.01 : 0.99);
      const n = Math.hypot(v.x, v.y) || 1;
      return { x: v.x / n, y: v.y / n };
    },
  };
}

function straight(from: Point, to: Point): Segment[] {
  return [{ kind: "L", a: from, b: to }];
}

function curved(from: Point, fromSide: Side, to: Point, toSide: Side): Segment[] {
  const k = Math.min(160, Math.max(32, dist(from, to) * 0.4));
  const o1 = outward(fromSide);
  const o2 = outward(toSide);
  return [
    {
      kind: "C",
      a: from,
      c1: { x: from.x + o1.x * k, y: from.y + o1.y * k },
      c2: { x: to.x + o2.x * k, y: to.y + o2.y * k },
      b: to,
    },
  ];
}

/** A smooth curve that leaves and enters perpendicular to the sides and passes through `via`. */
function curvedVia(from: Point, fromSide: Side, via: Point, to: Point, toSide: Side): Segment[] {
  const o1 = outward(fromSide);
  const o2 = outward(toSide);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const n = Math.hypot(dx, dy) || 1;
  const dir = { x: dx / n, y: dy / n }; // direction of travel through the via point
  const k1 = Math.min(160, Math.max(32, dist(from, via) * 0.4));
  const k2 = Math.min(160, Math.max(32, dist(via, to) * 0.4));
  return [
    {
      kind: "C",
      a: from,
      c1: { x: from.x + o1.x * k1, y: from.y + o1.y * k1 },
      c2: { x: via.x - dir.x * k1, y: via.y - dir.y * k1 },
      b: via,
    },
    {
      kind: "C",
      a: via,
      c1: { x: via.x + dir.x * k2, y: via.y + dir.y * k2 },
      c2: { x: to.x + o2.x * k2, y: to.y + o2.y * k2 },
      b: to,
    },
  ];
}

/** Drops repeated points and the middle point of three collinear ones. */
function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out.at(-1);
    if (last && Math.abs(last.x - p.x) < 1e-6 && Math.abs(last.y - p.y) < 1e-6) continue;
    out.push(p);
  }
  for (let i = out.length - 2; i >= 1; i--) {
    const a = out[i - 1]!;
    const b = out[i]!;
    const c = out[i + 1]!;
    if (Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) < 1e-6) out.splice(i, 1);
  }
  return out;
}

/** Orthogonal route that leaves and enters perpendicular to the sides, with a STUB-long straight run at each end. */
export function elbowPoints(from: Point, fromSide: Side, to: Point, toSide: Side, via?: Point): Point[] {
  const o1 = outward(fromSide);
  const o2 = outward(toSide);
  const s1 = { x: from.x + o1.x * STUB, y: from.y + o1.y * STUB };
  const s2 = { x: to.x + o2.x * STUB, y: to.y + o2.y * STUB };
  const h1 = o1.y === 0;
  const h2 = o2.y === 0;
  const mid: Point[] = [];
  if (h1 && h2) {
    const mx = via ? via.x : (s1.x + s2.x) / 2;
    mid.push({ x: mx, y: s1.y }, { x: mx, y: s2.y });
  } else if (!h1 && !h2) {
    const my = via ? via.y : (s1.y + s2.y) / 2;
    mid.push({ x: s1.x, y: my }, { x: s2.x, y: my });
  } else if (via) {
    // One horizontal and one vertical end: an S through the via point.
    if (h1) mid.push({ x: via.x, y: s1.y }, { x: via.x, y: via.y }, { x: s2.x, y: via.y });
    else mid.push({ x: s1.x, y: via.y }, { x: via.x, y: via.y }, { x: via.x, y: s2.y });
  } else if (h1) {
    mid.push({ x: s2.x, y: s1.y });
  } else {
    mid.push({ x: s1.x, y: s2.y });
  }
  return simplify([from, s1, ...mid, s2, to]);
}

function rounded(points: Point[], radius: number): Segment[] {
  const segs: Segment[] = [];
  let cursor = points[0]!;
  for (let i = 1; i < points.length; i++) {
    const corner = points[i]!;
    const next = points[i + 1];
    if (!next) {
      segs.push({ kind: "L", a: cursor, b: corner });
      break;
    }
    const lenIn = dist(cursor, corner);
    const lenOut = dist(corner, next);
    const r = Math.min(radius, lenIn / 2, lenOut / 2);
    const enter = lerp(corner, cursor, r / lenIn);
    const leave = lerp(corner, next, r / lenOut);
    if (dist(cursor, enter) > 1e-9) segs.push({ kind: "L", a: cursor, b: enter });
    segs.push({ kind: "Q", a: enter, c: corner, b: leave });
    cursor = leave;
  }
  return segs;
}

export function roundedElbow(points: Point[], radius: number): ConnectorPath {
  const corners = simplify(points);
  if (corners.length < 2) return build(straight(points[0]!, points[0]!));
  if (!radius) return build(corners.slice(1).map((b, i) => ({ kind: "L", a: corners[i]!, b })));
  return build(rounded(corners, radius));
}

/** The path of a connector between two anchors, with lookup of points and directions along it. */
export function connectorPath(
  routing: Routing,
  from: Point,
  fromSide: Side,
  to: Point,
  toSide: Side,
  bend?: Point,
): ConnectorPath {
  switch (routing) {
    case "straight":
      return build(bend ? [...straight(from, bend), ...straight(bend, to)] : straight(from, to));
    case "curved":
      return build(bend ? curvedVia(from, fromSide, bend, to, toSide) : curved(from, fromSide, to, toSide));
    case "elbow": {
      const points = elbowPoints(from, fromSide, to, toSide, bend);
      return build(points.length < 2 ? straight(from, to) : rounded(points, ELBOW_RADIUS));
    }
  }
}

// ---- end markers -------------------------------------------------------------------------------------------------

export interface MarkerShape {
  /** Path data in flow coordinates, with its tip at the connector's end point. */
  d: string;
  /** Filled markers are painted with the stroke colour; the arrow is an open chevron drawn as a stroke. */
  filled: boolean;
  /** How far the line should stop short of the end point so it does not poke through the marker. */
  inset: number;
}

/** Marker length for a stroke width. */
const markerSize = (strokeWidth: number) => 6 + 2.5 * strokeWidth;

/**
 * Geometry of an end marker as plain paths (not SVG `<marker>`, which exports unreliably). `tip` is the connector's end
 * point and `angle` the direction of travel into it, in radians (0 = towards +x). Returns null for "none".
 */
export function markerPath(
  kind: EndMarker,
  tip: Point,
  angle: number,
  strokeWidth: number,
): MarkerShape | null {
  if (kind === "none") return null;
  const L = markerSize(strokeWidth);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  // Point at `back` behind the tip along the line and `side` to its left.
  const p = (back: number, side: number): Point => ({
    x: tip.x - dx * back - dy * side,
    y: tip.y - dy * back + dx * side,
  });
  switch (kind) {
    case "arrow": {
      const w = L * 0.6;
      return { d: `M${pt(p(L, w))}L${pt(tip)}L${pt(p(L, -w))}`, filled: false, inset: 0 };
    }
    case "triangle": {
      const w = L * 0.5;
      return { d: `M${pt(tip)}L${pt(p(L, w))}L${pt(p(L, -w))}Z`, filled: true, inset: L };
    }
    case "diamond": {
      const w = L * 0.4;
      return {
        d: `M${pt(tip)}L${pt(p(L / 2, w))}L${pt(p(L, 0))}L${pt(p(L / 2, -w))}Z`,
        filled: true,
        inset: L,
      };
    }
    case "circle": {
      const r = L * 0.35;
      const c = p(r, 0);
      return {
        d: `M${pt({ x: c.x + r, y: c.y })}A${r2(r)} ${r2(r)} 0 1 0 ${pt({ x: c.x - r, y: c.y })}A${r2(r)} ${r2(r)} 0 1 0 ${pt({ x: c.x + r, y: c.y })}Z`,
        filled: true,
        inset: 2 * r,
      };
    }
  }
}
