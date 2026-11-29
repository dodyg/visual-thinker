// Where a connector sits for the current shapes: which sides, which path, which markers. Pure (no React, no store).
import type { Rect } from "@/geometry/bounds";
import {
  anchorPoint,
  autoSides,
  connectorPath,
  markerPath,
  type ConnectorPath,
  type MarkerShape,
  type Point,
} from "@/geometry/connectors";
import { getMeasurer } from "@/canvas/measurer";
import { absoluteRect, mapLayout } from "@/features/mindmap/geometry";
import type { Measurer } from "@/geometry/text";
import type { ConnectorEnd, ConnectorItem, DocState, Id, Item, Side } from "@/model/types";

/** The box of an item a connector can attach to; null for items without one (connectors, mind maps for now). */
export function attachRect(item: Item | undefined): Rect | null {
  if (!item || item.type === "connector" || item.type === "mindmap") return null;
  return { x: item.x, y: item.y, w: item.w, h: item.h };
}

/**
 * The box a connector end attaches to: the item's box, or for an end on a mind map topic that topic's box. A topic
 * hidden by a collapsed branch is replaced by its nearest visible ancestor. The measurer is only needed for topics.
 */
export function endRect(item: Item | undefined, end: ConnectorEnd, measurer?: Measurer): Rect | null {
  if (end.topicId !== undefined && item?.type === "mindmap") {
    const rects = mapLayout(item, measurer ?? getMeasurer());
    let id: Id | null = end.topicId;
    while (id !== null && !rects.has(id)) id = item.topics[id]?.parentId ?? null;
    const r = id === null ? undefined : rects.get(id);
    return r ? absoluteRect(item, r) : null;
  }
  return attachRect(item);
}

export interface ConnectorLayout {
  from: Point;
  to: Point;
  fromSide: Side;
  toSide: Side;
  /** Full route, anchor to anchor (labels and hit areas follow this one). */
  full: ConnectorPath;
  /** Route to draw: shortened at ends that carry a filled marker so the line stays inside it. */
  line: ConnectorPath;
  startMarker: MarkerShape | null;
  endMarker: MarkerShape | null;
}

type EndSpec = Pick<ConnectorItem, "routing" | "start" | "end" | "strokeWidth"> & {
  source: { side?: Side };
  target: { side?: Side };
};

/**
 * Lays a connector out between two rects. Pinned sides are honoured; unpinned ends take the best side
 * (`autoSides`). Ends with a filled marker pull the line back by the marker's inset.
 */
export function layoutConnector(c: EndSpec, src: Rect, tgt: Rect): ConnectorLayout {
  const pinned: { source?: Side; target?: Side } = {};
  if (c.source.side) pinned.source = c.source.side;
  if (c.target.side) pinned.target = c.target.side;
  const [fromSide, toSide] = autoSides(src, tgt, pinned);
  const from = anchorPoint(src, fromSide);
  const to = anchorPoint(tgt, toSide);
  const full = connectorPath(c.routing, from, fromSide, to, toSide);

  const startTan = full.tangentAt(0);
  const endTan = full.tangentAt(1);
  const startAngle = Math.atan2(-startTan.y, -startTan.x); // travelling out through the start point
  const endAngle = Math.atan2(endTan.y, endTan.x);
  const startMarker = markerPath(c.start, from, startAngle, c.strokeWidth);
  const endMarker = markerPath(c.end, to, endAngle, c.strokeWidth);

  const i0 = startMarker?.inset ?? 0;
  const i1 = endMarker?.inset ?? 0;
  const line =
    i0 === 0 && i1 === 0
      ? full
      : connectorPath(
          c.routing,
          { x: from.x + startTan.x * i0, y: from.y + startTan.y * i0 },
          fromSide,
          { x: to.x - endTan.x * i1, y: to.y - endTan.y * i1 },
          toSide,
        );
  return { from, to, fromSide, toSide, full, line, startMarker, endMarker };
}

/** Layout of a connector item in a document, or null when an end is missing or cannot be attached to. */
export function layoutInDoc(
  doc: Pick<DocState, "items">,
  c: ConnectorItem,
  measurer?: Measurer,
): ConnectorLayout | null {
  const src = endRect(doc.items[c.source.itemId], c.source, measurer);
  const tgt = endRect(doc.items[c.target.itemId], c.target, measurer);
  return src && tgt ? layoutConnector(c, src, tgt) : null;
}

/** The area a laid-out connector paints: the sampled route grown by the stroke and marker size. */
export function layoutBounds(layout: ConnectorLayout, strokeWidth: number): Rect {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (let i = 0; i <= 64; i++) {
    const p = layout.full.labelPoint(i / 64);
    x1 = Math.min(x1, p.x);
    y1 = Math.min(y1, p.y);
    x2 = Math.max(x2, p.x);
    y2 = Math.max(y2, p.y);
  }
  const grow = strokeWidth / 2 + (layout.startMarker || layout.endMarker ? 6 + 2.5 * strokeWidth : 0);
  return { x: x1 - grow, y: y1 - grow, w: x2 - x1 + 2 * grow, h: y2 - y1 + 2 * grow };
}

// ---- dropping a connector end ------------------------------------------------------------------------------------

/** Distance within which a drop snaps to a side's anchor (and pins that side). */
export const PIN_RADIUS = 16;

export interface EndTarget {
  itemId: Id;
  /** Present when the drop was close to a side's anchor: the connector pins that side. */
  side?: Side;
}

/**
 * What a connector end dropped at `p` attaches to: the topmost attachable item under the point, with a side when the
 * point is within PIN_RADIUS of that side's anchor. Null over empty canvas.
 */
export function endTargetAt(doc: Pick<DocState, "items" | "order">, p: Point): EndTarget | null {
  for (let i = doc.order.length - 1; i >= 0; i--) {
    const id = doc.order[i]!;
    const r = attachRect(doc.items[id]);
    if (!r || p.x < r.x || p.x > r.x + r.w || p.y < r.y || p.y > r.y + r.h) continue;
    let best: { side: Side; d: number } | null = null;
    for (const side of ["top", "right", "bottom", "left"] as const) {
      const a = anchorPoint(r, side);
      const d = Math.hypot(a.x - p.x, a.y - p.y);
      if (d <= PIN_RADIUS && (!best || d < best.d)) best = { side, d };
    }
    return best ? { itemId: id, side: best.side } : { itemId: id };
  }
  return null;
}

// ---- a shape created at the end of a dragged connector -------------------------------------------------------------

export const OPPOSITE_SIDE: Record<Side, Side> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

/**
 * The side of a new shape that faces the connector's start: opposite the pinned start side when there is one, else the
 * side facing back along the dominant direction from the start shape to the drop point.
 */
export function facingSide(from: Rect, startSide: Side | undefined, drop: Point): Side {
  if (startSide) return OPPOSITE_SIDE[startSide];
  const dx = drop.x - (from.x + from.w / 2);
  const dy = drop.y - (from.y + from.h / 2);
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "left" : "right";
  return dy >= 0 ? "top" : "bottom";
}

/** Top-left of a w x h shape placed so the middle of its `side` touches `drop`. */
export function placeWithSideAt(drop: Point, size: { w: number; h: number }, side: Side): Point {
  switch (side) {
    case "left":
      return { x: drop.x, y: drop.y - size.h / 2 };
    case "right":
      return { x: drop.x - size.w, y: drop.y - size.h / 2 };
    case "top":
      return { x: drop.x - size.w / 2, y: drop.y };
    case "bottom":
      return { x: drop.x - size.w / 2, y: drop.y - size.h };
  }
}
