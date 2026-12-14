import { getMeasurer } from "@/canvas/measurer";
import { mapBounds } from "@/features/mindmap/geometry";
import { intersects, type Rect } from "@/geometry/bounds";
import { endRect, layoutBounds, layoutInDoc } from "@/geometry/connectorLayout";
import type { ConnectorItem, DocState, Id, ShapeItem } from "@/model/types";
import { QUICK_ADD_GAP } from "./quickAdd";

export interface Insertion {
  edgeId: Id;
  shapeId: Id;
  path: string;
  positions: (Rect & { id: Id })[];
}

// Make room in a tight horizontal or vertical run. Move only the connected continuation,
// and refuse to push grouped or locked shapes, or to land on unrelated items.
function makeRoom(doc: DocState, edge: ConnectorItem, shape: ShapeItem): Insertion["positions"] | null {
  const a = doc.items[edge.source.itemId];
  const b = doc.items[edge.target.itemId];
  const from = endRect(a, edge.source);
  const to = endRect(b, edge.target);
  if (!from || !to) return null;
  const horizontal = Math.abs(from.y + from.h / 2 - to.y - to.h / 2) < 1;
  const vertical = Math.abs(from.x + from.w / 2 - to.x - to.w / 2) < 1;
  if ((!horizontal && !vertical) || edge.bend || a?.type !== "shape" || b?.type !== "shape") {
    return intersects(shape, from) || intersects(shape, to) ? null : [shape];
  }
  const axis = horizontal ? "x" : "y";
  const size = horizontal ? "w" : "h";
  const sign = Math.sign(b[axis] - a[axis]);
  const gap = sign > 0 ? b[axis] - a[axis] - a[size] : a[axis] - b[axis] - b[size];
  if (gap < 0) return null;
  const space =
    gap >= shape[size] + 32 ? (gap - shape[size]) / 2 : Math.max(16, Math.min(gap, QUICK_ADD_GAP));
  const shift = sign * (shape[size] + 2 * space - gap);
  const placed = { ...shape, x: a.x + (a.w - shape.w) / 2, y: a.y + (a.h - shape.h) / 2 };
  placed[axis] = a[axis] + sign * (space + (sign > 0 ? a[size] : shape[size]));
  const moved = new Map<Id, ShapeItem>([[shape.id, placed]]);
  const items = Object.values(doc.items);
  if (shift) {
    const queue = [b];
    for (const node of queue) {
      if (moved.has(node.id)) continue;
      if (node.locked || node.groupId) return null;
      moved.set(node.id, { ...node, [axis]: node[axis] + shift });
      for (const link of items) {
        if (link.type !== "connector" || link.source.itemId !== node.id) continue;
        const next = doc.items[link.target.itemId];
        if (next?.type !== "shape" || sign * (next[axis] - node[axis]) <= 0) continue;
        const aligned = horizontal
          ? next.y + next.h / 2 === node.y + node.h / 2
          : next.x + next.w / 2 === node.x + node.w / 2;
        if (aligned) queue.push(next);
      }
    }
  }
  for (const item of items) {
    if (moved.has(item.id) || item.type === "connector") continue;
    const bounds = item.type === "mindmap" ? mapBounds(item, getMeasurer()) : item;
    if (bounds) for (const rect of moved.values()) if (intersects(rect, bounds)) return null;
  }
  return [...moved.values()].map(({ id, x, y, w, h }) => ({ id, x, y, w, h }));
}

/** Cache the original routes once per drag. An elbow would otherwise dodge the approaching shape. */
export function insertionFinder(doc: DocState, shapeId: Id) {
  const routes = Object.values(doc.items).flatMap((edge) => {
    if (
      edge.type !== "connector" ||
      edge.groupId ||
      edge.source.itemId === shapeId ||
      edge.target.itemId === shapeId
    )
      return [];
    const layout = layoutInDoc(doc, edge);
    return layout ? [{ edge, bounds: layoutBounds(layout, edge.strokeWidth), path: layout.full }] : [];
  });
  return (shape: ShapeItem, zoom: number): Insertion | null => {
    const center = { x: shape.x + shape.w / 2, y: shape.y + shape.h / 2 };
    let best = Math.min(14 / zoom, Math.max(6, Math.min(shape.w, shape.h) / 2));
    const box: Rect = { x: center.x - best, y: center.y - best, w: best * 2, h: best * 2 };
    let result: Insertion | null = null;
    for (const { edge, bounds, path } of routes) {
      if (!intersects(box, bounds)) continue;
      const t = path.nearestT(center);
      const p = path.labelPoint(t);
      const distance = Math.hypot(p.x - center.x, p.y - center.y);
      if (distance > best || t <= 0.02 || t >= 0.98) continue;
      const positions = makeRoom(doc, edge, shape);
      if (!positions) continue;
      best = distance;
      result = { shapeId, edgeId: edge.id, path: path.d, positions };
    }
    return result;
  };
}
