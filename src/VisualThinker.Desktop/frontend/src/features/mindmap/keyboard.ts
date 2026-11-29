// Keyboard navigation between mind map topics (P3-04). Pure: works on the model and a computed layout.
import type { Rect } from "@/geometry/bounds";
import type { Id, MindMapItem } from "@/model/types";
import { children } from "./model";

export type ArrowKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";

type Layout = Map<Id, Rect>;

const cx = (r: Rect) => r.x + r.w / 2;
const cy = (r: Rect) => r.y + r.h / 2;

function depthOf(map: MindMapItem, id: Id): number {
  let d = 0;
  for (let t = map.topics[id]; t && t.parentId !== null; t = map.topics[t.parentId]) d++;
  return d;
}

/** Which side of the root a topic is on. In the right and down layouts everything counts as "right". */
function sideOf(map: MindMapItem, rects: Layout, id: Id): "left" | "right" {
  const r = rects.get(id);
  if (map.layout === "balancedVertical") return r && cy(r) < 0 ? "left" : "right"; // "left" = above the root
  return map.layout === "balanced" && r && cx(r) < 0 ? "left" : "right";
}

const visibleKids = (map: MindMapItem, rects: Layout, id: Id) =>
  map.topics[id]?.collapsed ? [] : children(map, id).filter((c) => rects.has(c.id));

/** Previous or next visible sibling; null at the end of the list or for the root. */
function sibling(map: MindMapItem, rects: Layout, id: Id, step: -1 | 1): Id | null {
  const parent = map.topics[id]?.parentId;
  if (parent === null || parent === undefined) return null;
  const sibs = children(map, parent).filter((c) => rects.has(c.id));
  const i = sibs.findIndex((s) => s.id === id);
  return sibs[i + step]?.id ?? null;
}

/**
 * The nearest topic of the same depth and side that lies above (-1) or below (1) in the picture: how Up and Down move
 * on past the end of a sibling list ("falls through to cousins by y position"). Down layout: by x instead.
 */
function cousin(map: MindMapItem, rects: Layout, id: Id, step: -1 | 1): Id | null {
  const me = rects.get(id);
  if (!me) return null;
  const depth = depthOf(map, id);
  const side = sideOf(map, rects, id);
  const vertical = map.layout === "down" || map.layout === "balancedVertical";
  let best: { id: Id; d: number; tie: number } | null = null;
  for (const [other, r] of rects) {
    if (other === id || depthOf(map, other) !== depth || sideOf(map, rects, other) !== side) continue;
    const along = vertical ? cx(r) - cx(me) : cy(r) - cy(me);
    if (along * step <= 0) continue;
    const d = Math.abs(along);
    const tie = Math.abs(vertical ? cy(r) - cy(me) : cx(r) - cx(me));
    if (!best || d < best.d || (d === best.d && tie < best.tie)) best = { id: other, d, tie };
  }
  return best?.id ?? null;
}

/**
 * Where an arrow key moves the selection from topic `id`, or null when it goes nowhere.
 * Balanced: Left / Right go to the parent or the first child depending on which side of the root the topic is (from
 * the root, to the first child on that side); Up / Down go to the previous / next visible sibling, then cousins.
 * Right layout: the same with everything on the right. Down layout: Down = first child, Up = parent, Left / Right =
 * previous / next sibling (then cousins).
 */
export function navigateTopic(map: MindMapItem, rects: Layout, id: Id, key: ArrowKey): Id | null {
  const topic = map.topics[id];
  if (!topic || !rects.has(id)) return null;
  const isRoot = topic.parentId === null;
  const kids = visibleKids(map, rects, id);

  if (map.layout === "down") {
    if (key === "ArrowDown") return kids[0]?.id ?? null;
    if (key === "ArrowUp") return topic.parentId;
    const step = key === "ArrowRight" ? 1 : -1;
    return isRoot ? null : (sibling(map, rects, id, step) ?? cousin(map, rects, id, step));
  }

  if (map.layout === "balancedVertical") {
    // Balanced turned a quarter: Up / Down go away from or back towards the root by side; Left / Right walk siblings.
    if (key === "ArrowLeft" || key === "ArrowRight") {
      const step = key === "ArrowRight" ? 1 : -1;
      return isRoot ? null : (sibling(map, rects, id, step) ?? cousin(map, rects, id, step));
    }
    const toBottom = key === "ArrowDown";
    if (isRoot) {
      const onSide = kids.filter((k) => (sideOf(map, rects, k.id) === "right") === toBottom);
      return onSide[0]?.id ?? null;
    }
    const outward = sideOf(map, rects, id) === "right" ? toBottom : !toBottom;
    return outward ? (kids[0]?.id ?? null) : topic.parentId;
  }

  if (key === "ArrowUp" || key === "ArrowDown") {
    if (isRoot) return null;
    const step = key === "ArrowDown" ? 1 : -1;
    return sibling(map, rects, id, step) ?? cousin(map, rects, id, step);
  }

  const toRight = key === "ArrowRight";
  if (isRoot) {
    const onSide = kids.filter((k) => (sideOf(map, rects, k.id) === "right") === toRight);
    return onSide[0]?.id ?? null;
  }
  const outward = sideOf(map, rects, id) === "right" ? toRight : !toRight;
  return outward ? (kids[0]?.id ?? null) : topic.parentId;
}

/** The topic to select after removing `id`: the next sibling, else the previous, else the parent. */
export function selectionAfterRemoval(map: MindMapItem, id: Id): Id | null {
  const parent = map.topics[id]?.parentId;
  if (parent === null || parent === undefined) return null;
  const sibs = children(map, parent);
  const i = sibs.findIndex((s) => s.id === id);
  return sibs[i + 1]?.id ?? sibs[i - 1]?.id ?? parent;
}
