// Mind map geometry shared by the canvas and export (P3-03): absolute topic rectangles, the map's bounds, branch
// edges as tapered curves. Pure apart from the memo.
import { unionRects, type Rect } from "@/geometry/bounds";
import type { Measurer } from "@/geometry/text";
import type { Id, MindMapItem } from "@/model/types";
import { layoutMindMap } from "./layout";
import { children } from "./model";

/** Edge thickness at the parent end and at the child end. */
export const EDGE_WIDTH_PARENT = 4;
export const EDGE_WIDTH_CHILD = 1.5;

const memo = new WeakMap<MindMapItem, { measurer: Measurer; rects: Map<Id, Rect> }>();

/** Layout of a map, relative to its root centre. Memoized per map object (and measurer). */
export function mapLayout(map: MindMapItem, measurer: Measurer): Map<Id, Rect> {
  const hit = memo.get(map);
  if (hit && hit.measurer === measurer) return hit.rects;
  const rects = layoutMindMap(map, measurer);
  memo.set(map, { measurer, rects });
  return rects;
}

/** Where a topic sits on the board: its layout rectangle moved to the map's position. */
export function absoluteRect(map: MindMapItem, rect: Rect): Rect {
  return { x: map.x + rect.x, y: map.y + rect.y, w: rect.w, h: rect.h };
}

/** Everything a map covers on the board (all visible topics). */
export function mapBounds(map: MindMapItem, measurer: Measurer): Rect {
  const all = [...mapLayout(map, measurer).values()].map((r) => absoluteRect(map, r));
  return unionRects(all) ?? { x: map.x, y: map.y, w: 0, h: 0 };
}

export interface BranchEdge {
  parentId: Id;
  childId: Id;
}

/** Parent-to-child links among visible topics. */
export function branchEdges(map: MindMapItem, rects: Map<Id, Rect>): BranchEdge[] {
  const out: BranchEdge[] = [];
  for (const id of rects.keys()) {
    for (const c of children(map, id)) if (rects.has(c.id)) out.push({ parentId: id, childId: c.id });
  }
  return out;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * A filled, tapered curve from the parent's near edge to the child's near edge (4 px thick at the parent, 1.5 px at
 * the child): two offset Beziers joined into one closed path. `vertical` links bottom-to-top for the down layout;
 * otherwise it leaves the side of the parent that faces the child.
 */
export function taperedPath(parent: Rect, child: Rect, vertical: boolean): string {
  let ax: number, ay: number, bx: number, by: number;
  if (vertical) {
    ax = parent.x + parent.w / 2;
    ay = parent.y + parent.h;
    bx = child.x + child.w / 2;
    by = child.y;
    if (by < ay) {
      ay = parent.y;
      by = child.y + child.h;
    }
    const my = (ay + by) / 2;
    const a = EDGE_WIDTH_PARENT / 2;
    const b = EDGE_WIDTH_CHILD / 2;
    return (
      `M${r2(ax - a)} ${r2(ay)}C${r2(ax - a)} ${r2(my)} ${r2(bx - b)} ${r2(my)} ${r2(bx - b)} ${r2(by)}` +
      `L${r2(bx + b)} ${r2(by)}C${r2(bx + b)} ${r2(my)} ${r2(ax + a)} ${r2(my)} ${r2(ax + a)} ${r2(ay)}Z`
    );
  }
  const childRight = child.x + child.w / 2 >= parent.x + parent.w / 2;
  ax = childRight ? parent.x + parent.w : parent.x;
  ay = parent.y + parent.h / 2;
  bx = childRight ? child.x : child.x + child.w;
  by = child.y + child.h / 2;
  const mx = (ax + bx) / 2;
  const a = EDGE_WIDTH_PARENT / 2;
  const b = EDGE_WIDTH_CHILD / 2;
  return (
    `M${r2(ax)} ${r2(ay - a)}C${r2(mx)} ${r2(ay - a)} ${r2(mx)} ${r2(by - b)} ${r2(bx)} ${r2(by - b)}` +
    `L${r2(bx)} ${r2(by + b)}C${r2(mx)} ${r2(by + b)} ${r2(mx)} ${r2(ay + a)} ${r2(ax)} ${r2(ay + a)}Z`
  );
}
