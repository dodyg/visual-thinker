import type { Rect } from "./shapes";
import { spacingSnap, type GapMarker } from "./spacing";

/** An alignment guide: a line at `position` on `axis` ("x" = vertical line at x), spanning from..to. */
export interface Guide {
  axis: "x" | "y";
  position: number;
  from: number;
  to: number;
}

export interface SnapOptions {
  /** Grid step for the fallback snap. Default 8. */
  grid?: number;
  /** Alt held: no snapping at all. */
  disabled?: boolean;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: Guide[];
  markers: GapMarker[];
}

/** Screen-pixel threshold for snapping, divided by zoom to get flow units. */
export const SNAP_THRESHOLD_PX = 6;

const points = (lo: number, size: number): [number, number, number] => [lo, lo + size / 2, lo + size];

function axisSnap(
  movingLo: number,
  movingSize: number,
  others: Rect[],
  horizontal: boolean,
  threshold: number,
) {
  const mine = points(movingLo, movingSize);
  let best: number | null = null;
  const hits: { delta: number; position: number; other: Rect }[] = [];
  for (const o of others) {
    const theirs = horizontal ? points(o.x, o.w) : points(o.y, o.h);
    for (const t of theirs) {
      for (const m of mine) {
        const delta = t - m;
        if (Math.abs(delta) > threshold) continue;
        if (best === null || Math.abs(delta) < Math.abs(best) - 1e-9) best = delta;
        hits.push({ delta, position: t, other: o });
      }
    }
  }
  if (best === null) return null;
  const chosen = best;
  return { delta: chosen, hits: hits.filter((h) => Math.abs(h.delta - chosen) < 1e-6) };
}

/**
 * Snaps a moving rect to the other items. Candidates are the left/centre/right (and top/middle/bottom) of every other
 * item within 6 screen px (threshold / zoom). Where no alignment applies, equal spacing is tried, and if that does not
 * apply either, the axis snaps to the 8 px grid.
 */
export function snap(moving: Rect, others: Rect[], zoom: number, opts: SnapOptions = {}): SnapResult {
  if (opts.disabled) return { dx: 0, dy: 0, guides: [], markers: [] };
  const grid = opts.grid ?? 8;
  const threshold = SNAP_THRESHOLD_PX / zoom;

  const sx = axisSnap(moving.x, moving.w, others, true, threshold);
  const sy = axisSnap(moving.y, moving.h, others, false, threshold);
  const spacing = spacingSnap(moving, others, threshold);

  const dx = sx ? sx.delta : (spacing.dx ?? Math.round(moving.x / grid) * grid - moving.x);
  const dy = sy ? sy.delta : (spacing.dy ?? Math.round(moving.y / grid) * grid - moving.y);

  const snapped: Rect = { x: moving.x + dx, y: moving.y + dy, w: moving.w, h: moving.h };
  const guides: Guide[] = [];
  for (const h of sx?.hits ?? []) {
    const top = Math.min(snapped.y, h.other.y);
    const bottom = Math.max(snapped.y + snapped.h, h.other.y + h.other.h);
    guides.push({ axis: "x", position: h.position, from: top, to: bottom });
  }
  for (const h of sy?.hits ?? []) {
    const left = Math.min(snapped.x, h.other.x);
    const right = Math.max(snapped.x + snapped.w, h.other.x + h.other.w);
    guides.push({ axis: "y", position: h.position, from: left, to: right });
  }
  // Gap markers are only drawn for axes that actually snapped to equal spacing.
  const markers: GapMarker[] = [];
  if (!sx && spacing.dx !== null) markers.push(...spacing.markers.filter((m) => m.y1 === m.y2));
  if (!sy && spacing.dy !== null) markers.push(...spacing.markers.filter((m) => m.x1 === m.x2));
  return { dx, dy, guides: dedupe(guides), markers };
}

function dedupe(guides: Guide[]): Guide[] {
  const seen = new Map<string, Guide>();
  for (const g of guides) {
    const key = `${g.axis}:${g.position}`;
    const prev = seen.get(key);
    seen.set(key, prev ? { ...g, from: Math.min(prev.from, g.from), to: Math.max(prev.to, g.to) } : g);
  }
  return [...seen.values()];
}

export function unionRect(rects: Rect[]): Rect {
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
