import type { Rect } from "./shapes";

/** A gap marker to draw between two edges (flow coordinates). */
export interface GapMarker {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SpacingResult {
  /** Adjustment to apply to the moving rect, or null when no equal spacing was found on that axis. */
  dx: number | null;
  dy: number | null;
  markers: GapMarker[];
}

const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;

interface Candidate {
  delta: number;
  gaps: [number, number][]; // [from, to] along the axis for the markers
  cross: [number, number]; // extent on the other axis, for marker placement
}

/** Equal-gap candidates along one axis. `horizontal` = items sit in a row (x axis). */
function axisCandidates(moving: Rect, others: Rect[], horizontal: boolean): Candidate[] {
  const pos = (r: Rect) => (horizontal ? r.x : r.y);
  const size = (r: Rect) => (horizontal ? r.w : r.h);
  const crossPos = (r: Rect) => (horizontal ? r.y : r.x);
  const crossSize = (r: Rect) => (horizontal ? r.h : r.w);

  // Only items that share the row (or column) with the moving rect take part.
  const row = others
    .filter((o) =>
      overlaps(
        crossPos(o),
        crossPos(o) + crossSize(o),
        crossPos(moving),
        crossPos(moving) + crossSize(moving),
      ),
    )
    .sort((a, b) => pos(a) - pos(b));
  const out: Candidate[] = [];
  const cross: [number, number] = [crossPos(moving), crossPos(moving) + crossSize(moving)];
  const m0 = pos(moving);
  const m1 = m0 + size(moving);

  // 1. Between two neighbours: make both gaps equal.
  for (let i = 0; i + 1 < row.length; i++) {
    const a = row[i]!;
    const b = row[i + 1]!;
    const aEnd = pos(a) + size(a);
    if (m0 >= aEnd && m1 <= pos(b)) {
      const left = m0 - aEnd;
      const right = pos(b) - m1;
      const delta = (right - left) / 2;
      const g = left + delta;
      out.push({
        delta,
        gaps: [
          [aEnd, aEnd + g],
          [aEnd + g + size(moving), pos(b)],
        ],
        cross,
      });
    }
  }
  // 2. After a pair, or before a pair: repeat the gap that the pair already has.
  for (let i = 0; i + 1 < row.length; i++) {
    const a = row[i]!;
    const b = row[i + 1]!;
    const gap = pos(b) - (pos(a) + size(a));
    if (gap < 0) continue;
    const bEnd = pos(b) + size(b);
    if (m0 >= bEnd) {
      const target = bEnd + gap;
      out.push({
        delta: target - m0,
        gaps: [
          [pos(a) + size(a), pos(b)],
          [bEnd, target],
        ],
        cross,
      });
    }
    if (m1 <= pos(a)) {
      const target = pos(a) - gap - size(moving);
      out.push({
        delta: target - m0,
        gaps: [
          [target + size(moving), pos(a)],
          [pos(a) + size(a), pos(b)],
        ],
        cross,
      });
    }
  }
  return out;
}

/**
 * Equal spacing: when the moving rect and at least two others are in a row or column and the moving rect is within
 * `threshold` of making two gaps equal, returns the adjustment and the gap markers to draw.
 */
export function spacingSnap(moving: Rect, others: Rect[], threshold: number): SpacingResult {
  const result: SpacingResult = { dx: null, dy: null, markers: [] };
  for (const horizontal of [true, false]) {
    const best = axisCandidates(moving, others, horizontal)
      .filter((c) => Math.abs(c.delta) <= threshold)
      .sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta))[0];
    if (!best) continue;
    if (horizontal) result.dx = best.delta;
    else result.dy = best.delta;
    const mid = (best.cross[0] + best.cross[1]) / 2;
    for (const [from, to] of best.gaps) {
      result.markers.push(
        horizontal ? { x1: from, y1: mid, x2: to, y2: mid } : { x1: mid, y1: from, x2: mid, y2: to },
      );
    }
  }
  return result;
}

/** Positive edge-to-edge distances to the nearest neighbour in each direction. */
export function neighbourGaps(r: Rect, others: Rect[]): GapMarker[] {
  const nearest = new Map<string, GapMarker>();
  function offer(side: string, m: GapMarker) {
    const prev = nearest.get(side);
    if (!prev || m.x2 - m.x1 + m.y2 - m.y1 < prev.x2 - prev.x1 + prev.y2 - prev.y1) nearest.set(side, m);
  }
  for (const o of others) {
    if (overlaps(r.y, r.y + r.h, o.y, o.y + o.h)) {
      const y = (Math.max(r.y, o.y) + Math.min(r.y + r.h, o.y + o.h)) / 2;
      if (o.x > r.x + r.w) offer("right", { x1: r.x + r.w, x2: o.x, y1: y, y2: y });
      if (r.x > o.x + o.w) offer("left", { x1: o.x + o.w, x2: r.x, y1: y, y2: y });
    }
    if (overlaps(r.x, r.x + r.w, o.x, o.x + o.w)) {
      const x = (Math.max(r.x, o.x) + Math.min(r.x + r.w, o.x + o.w)) / 2;
      if (o.y > r.y + r.h) offer("below", { x1: x, x2: x, y1: r.y + r.h, y2: o.y });
      if (r.y > o.y + o.h) offer("above", { x1: x, x2: x, y1: o.y + o.h, y2: r.y });
    }
  }
  return [...nearest.values()];
}
