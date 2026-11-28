// Quick-add placement (P2-05). Pure: no React, no store.
import type { Rect } from "@/geometry/bounds";
import { attachRect } from "@/geometry/connectorLayout";
import type { DocState, Id, Side } from "@/model/types";

/** Distance between a shape and the copy added beside it. */
export const QUICK_ADD_GAP = 64;
/** Room kept free around the new shape when checking for overlaps. */
export const OVERLAP_MARGIN = 8;
/** Sideways step when the first spot is taken (decision D11). */
export const SHIFT_STEP = 24;
const MAX_SHIFTS = 60;

const overlaps = (a: Rect, b: Rect, margin: number) =>
  a.x - margin < b.x + b.w &&
  b.x - margin < a.x + a.w &&
  a.y - margin < b.y + b.h &&
  b.y - margin < a.y + a.h;

/**
 * Where the copy of `fromId` goes when added on `side`: SHIFT-free spot is 64 px away from that side with centres
 * aligned. When it would overlap another item (8 px margin) it moves sideways, perpendicular to the add direction, in
 * 24 px steps alternating +, -, +2, -2... (decision D11). Returns the top-left, or null for a missing or unattachable
 * item.
 */
export function planQuickAdd(
  doc: Pick<DocState, "items" | "order">,
  fromId: Id,
  side: Side,
): { x: number; y: number } | null {
  const src = attachRect(doc.items[fromId]);
  if (!src) return null;
  const { w, h } = src;
  const horizontal = side === "left" || side === "right";
  const base =
    side === "right"
      ? { x: src.x + src.w + QUICK_ADD_GAP, y: src.y + (src.h - h) / 2 }
      : side === "left"
        ? { x: src.x - QUICK_ADD_GAP - w, y: src.y + (src.h - h) / 2 }
        : side === "bottom"
          ? { x: src.x + (src.w - w) / 2, y: src.y + src.h + QUICK_ADD_GAP }
          : { x: src.x + (src.w - w) / 2, y: src.y - QUICK_ADD_GAP - h };

  const others: Rect[] = [];
  for (const id of doc.order) {
    const r = attachRect(doc.items[id]);
    if (r) others.push(r);
  }
  for (let i = 0; i <= MAX_SHIFTS; i++) {
    // 0, +1, -1, +2, -2, ...
    const k = i === 0 ? 0 : i % 2 === 1 ? (i + 1) / 2 : -(i / 2);
    const shift = k * SHIFT_STEP;
    const at = horizontal ? { x: base.x, y: base.y + shift } : { x: base.x + shift, y: base.y };
    const rect = { x: at.x, y: at.y, w, h };
    if (!others.some((o) => overlaps(rect, o, OVERLAP_MARGIN))) return at;
  }
  return base; // a hopelessly crowded spot: use the first choice rather than fail
}
