import type { Rect } from "@/geometry/shapes";
import type { Id, Item } from "@/model/types";
import { useBoardStore } from "../boardStore";

type Movable = Exclude<Item, { type: "connector" }>;

const isMovable = (item: Item | undefined): item is Movable => !!item && item.type !== "connector";

function boundsOf(item: Movable): Rect {
  return item.type === "mindmap"
    ? { x: item.x, y: item.y, w: 0, h: 0 }
    : { x: item.x, y: item.y, w: item.w, h: item.h };
}

export type Align = "left" | "center" | "right" | "top" | "middle" | "bottom";

/** Aligns the selected items to the edge or centre of their combined bounds. Needs at least two items. */
export function alignItems(ids: Iterable<Id>, how: Align): void {
  useBoardStore.getState().apply("Align", (d) => {
    const items = [...ids]
      .map((id) => d.items[id])
      .filter(isMovable)
      .filter((i) => !i.locked);
    const all = [...ids].map((id) => d.items[id]).filter(isMovable);
    if (all.length < 2) return;
    const rects = all.map(boundsOf);
    const x0 = Math.min(...rects.map((r) => r.x));
    const x1 = Math.max(...rects.map((r) => r.x + r.w));
    const y0 = Math.min(...rects.map((r) => r.y));
    const y1 = Math.max(...rects.map((r) => r.y + r.h));
    for (const item of items) {
      const r = boundsOf(item);
      if (how === "left") item.x = x0;
      else if (how === "right") item.x = x1 - r.w;
      else if (how === "center") item.x = (x0 + x1) / 2 - r.w / 2;
      else if (how === "top") item.y = y0;
      else if (how === "bottom") item.y = y1 - r.h;
      else item.y = (y0 + y1) / 2 - r.h / 2;
    }
  });
}

/** Spaces three or more items so the gaps between them are equal; the outermost two stay in place. */
export function distributeItems(ids: Iterable<Id>, axis: "horizontal" | "vertical"): void {
  useBoardStore.getState().apply("Distribute", (d) => {
    const items = [...ids].map((id) => d.items[id]).filter(isMovable);
    if (items.length < 3) return;
    const h = axis === "horizontal";
    const lo = (i: Movable) => (h ? i.x : i.y);
    const size = (i: Movable) => (h ? boundsOf(i).w : boundsOf(i).h);
    const sorted = [...items].sort((a, b) => lo(a) - lo(b));
    const first = sorted[0]!;
    const last = sorted.at(-1)!;
    const total = lo(last) + size(last) - lo(first);
    const gap = (total - sorted.reduce((s, i) => s + size(i), 0)) / (sorted.length - 1);
    let cursor = lo(first) + size(first) + gap;
    for (const item of sorted.slice(1, -1)) {
      if (!item.locked) {
        if (h) item.x = cursor;
        else item.y = cursor;
      }
      cursor += size(item) + gap;
    }
  });
}

/** Locks or unlocks items: locked items cannot be dragged, resized or edited, but stay selectable. */
export function setLocked(ids: Iterable<Id>, locked: boolean): void {
  useBoardStore.getState().apply(locked ? "Lock" : "Unlock", (d) => {
    for (const id of ids) {
      const item = d.items[id];
      if (!isMovable(item)) continue;
      if (locked) item.locked = true;
      else delete item.locked;
    }
  });
}

let nudgeTimer: ReturnType<typeof setTimeout> | null = null;
export const NUDGE_GESTURE_MS = 500;

/**
 * Moves the items by (dx, dy). Repeated nudges are one undo step: the gesture stays open until 500 ms after the
 * last call.
 */
export function nudge(ids: Iterable<Id>, dx: number, dy: number): void {
  const board = useBoardStore.getState();
  board.beginGesture();
  const list = [...ids];
  board.apply("Nudge", (d) => {
    for (const id of list) {
      const item = d.items[id];
      if (isMovable(item) && !item.locked) {
        item.x += dx;
        item.y += dy;
      }
    }
  });
  if (nudgeTimer) clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => {
    nudgeTimer = null;
    useBoardStore.getState().endGesture("Nudge");
  }, NUDGE_GESTURE_MS);
}

/** Closes any pending nudge gesture immediately (tests, and before undo). */
export function flushNudge(): void {
  if (!nudgeTimer) return;
  clearTimeout(nudgeTimer);
  nudgeTimer = null;
  useBoardStore.getState().endGesture("Nudge");
}
