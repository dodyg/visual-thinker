// Where a connector sits for the current shapes: which sides, which path, which markers. Pure (no React, no store).
import type { Rect } from "@/geometry/bounds";
import {
  anchorPoint,
  autoSides,
  connectorPath,
  elbowPoints,
  ELBOW_RADIUS,
  outward,
  roundedElbow,
  STUB,
  markerPath,
  type ConnectorPath,
  type MarkerShape,
  type Point,
} from "@/geometry/connectors";
import { blocks, detour, inflate } from "./orthogonalRouting";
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
  elbowBounds?: Rect;
  startMarker: MarkerShape | null;
  endMarker: MarkerShape | null;
}

type EndSpec = Pick<ConnectorItem, "routing" | "start" | "end" | "strokeWidth" | "bend"> & {
  source: { side?: Side };
  target: { side?: Side };
};

function elbowRoute(src: Rect, tgt: Rect, sides: [Side, Side], obstacles: Rect[], bend?: Point) {
  const [a, b] = sides;
  const from = anchorPoint(src, a);
  const to = anchorPoint(tgt, b);
  const initial = elbowPoints(from, a, to, b, bend);
  // A route the user dragged is kept wherever it clears the two joined shapes; other items do not push it away.
  if (bend && !blocks(initial, src) && !blocks(initial, tgt)) return { points: initial, radius: ELBOW_RADIUS };
  const stub = (p: Point, side: Side, length: number) => {
    const dir = outward(side);
    return { x: p.x + dir.x * length, y: p.y + dir.y * length };
  };

  // Prefer the familiar elbow whenever it clears the board. Reduce clearance in narrow passages.
  for (const gap of [12, 4, 1, 0]) {
    if (!blocks(initial, src) && !blocks(initial, tgt) && !obstacles.some((r) => blocks(initial, r, gap))) {
      return { points: initial, radius: Math.min(gap, ELBOW_RADIUS) };
    }
    const stubLength = gap === 12 ? STUB : Math.max(0.01, gap);
    const start = stub(from, a, stubLength);
    const end = stub(to, b, stubLength);
    if (
      obstacles.some((r) => blocks([from, start], r, gap) || blocks([to, end], r, gap)) ||
      blocks([from, start], tgt) ||
      blocks([to, end], src)
    )
      continue;
    const boxes = obstacles.map((r) => inflate(r, gap));
    const path = detour(start, end, [inflate(src, gap), inflate(tgt, gap)], boxes, initial);
    if (path) return { points: [from, ...path, to], radius: Math.min(gap, ELBOW_RADIUS) };
  }
  return null;
}

/**
 * Lays a connector out between two rects. Pinned sides are honoured; unpinned ends take the best side
 * (`autoSides`). Ends with a filled marker pull the line back by the marker's inset.
 */
export function layoutConnector(c: EndSpec, src: Rect, tgt: Rect, obstacles: Rect[] = []): ConnectorLayout {
  const pinned: { source?: Side; target?: Side } = {};
  if (c.source.side) pinned.source = c.source.side;
  if (c.target.side) pinned.target = c.target.side;
  let sides = autoSides(src, tgt, pinned);
  let route = c.routing === "elbow" ? elbowRoute(src, tgt, sides, obstacles, c.bend) : null;
  if (!route && c.routing === "elbow" && c.bend) route = elbowRoute(src, tgt, sides, obstacles);
  if (!route && c.routing === "elbow") {
    // A nearby box can cover an automatic port. Try other ports, keeping any explicitly pinned side.
    const all: Side[] = ["right", "left", "bottom", "top"];
    outer: for (const a of pinned.source
      ? [pinned.source]
      : [sides[0], ...all.filter((s) => s !== sides[0])]) {
      for (const b of pinned.target ? [pinned.target] : [sides[1], ...all.filter((s) => s !== sides[1])]) {
        if (a === sides[0] && b === sides[1]) continue;
        route = elbowRoute(src, tgt, [a, b], obstacles);
        if (route) {
          sides = [a, b];
          break outer;
        }
      }
    }
  }
  const [fromSide, toSide] = sides;
  const from = anchorPoint(src, fromSide);
  const to = anchorPoint(tgt, toSide);
  const full = route
    ? roundedElbow(route.points, route.radius)
    : connectorPath(c.routing, from, fromSide, to, toSide, c.bend);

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
      : route
        ? full.trim(i0, i1)
        : connectorPath(
            c.routing,
            { x: from.x + startTan.x * i0, y: from.y + startTan.y * i0 },
            fromSide,
            { x: to.x - endTan.x * i1, y: to.y - endTan.y * i1 },
            toSide,
            c.bend,
          );
  // The rounded orthogonal route stays inside the bounds of its vertices, even on very long detours.
  let elbowBounds: Rect | undefined;
  if (route) {
    const xs = route.points.map((p) => p.x);
    const ys = route.points.map((p) => p.y);
    const x = Math.min(...xs),
      y = Math.min(...ys);
    elbowBounds = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  return { from, to, fromSide, toSide, full, line, startMarker, endMarker, elbowBounds };
}

/** Layout of a connector item in a document, or null when an end is missing or cannot be attached to. */
export function layoutInDoc(
  doc: Pick<DocState, "items">,
  c: ConnectorItem,
  measurer?: Measurer,
): ConnectorLayout | null {
  const src = endRect(doc.items[c.source.itemId], c.source, measurer);
  const tgt = endRect(doc.items[c.target.itemId], c.target, measurer);
  if (!src || !tgt) return null;
  return layoutConnector(
    c,
    src,
    tgt,
    c.routing === "elbow"
      ? obstacleRects(doc.items, c.source.itemId, c.target.itemId, src, tgt, measurer)
      : [],
  );
}

export function obstacleRects(
  items: DocState["items"],
  sourceId: Id | undefined,
  targetId: Id | undefined,
  src: Rect,
  tgt: Rect,
  measurer?: Measurer,
): Rect[] {
  const obstacles: Rect[] = [];
  for (const item of Object.values(items)) {
    if (item.type === "mindmap") {
      for (const rel of mapLayout(item, measurer ?? getMeasurer()).values()) {
        const r = absoluteRect(item, rel);
        if (
          (item.id === sourceId && r.x === src.x && r.y === src.y) ||
          (item.id === targetId && r.x === tgt.x && r.y === tgt.y)
        )
          continue;
        obstacles.push(r);
      }
    } else if (item.type !== "connector" && item.id !== sourceId && item.id !== targetId) {
      obstacles.push(item);
    }
  }
  return obstacles;
}

/** The area a laid-out connector paints: the sampled route grown by the stroke and marker size. */
export function layoutBounds(layout: ConnectorLayout, strokeWidth: number): Rect {
  const grow = strokeWidth / 2 + (layout.startMarker || layout.endMarker ? 6 + 2.5 * strokeWidth : 0);
  if (layout.elbowBounds) return inflate(layout.elbowBounds, grow);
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

/** Inner share of an item (per axis, from its centre) where a dragged end attaches automatically instead of pinning. */
const AUTO_ZONE = 0.5;

/**
 * Like `endTargetAt`, for dragging an existing connector end: over the outer part of an item the end pins the side
 * nearest the pointer (so it can be moved to any side of the item it is on), and over its middle it stays automatic.
 */
export function reconnectTargetAt(doc: Pick<DocState, "items" | "order">, p: Point): EndTarget | null {
  const hit = endTargetAt(doc, p);
  if (!hit || hit.side) return hit;
  const r = attachRect(doc.items[hit.itemId]);
  if (!r || r.w <= 0 || r.h <= 0) return hit;
  const dx = (p.x - (r.x + r.w / 2)) / (r.w / 2);
  const dy = (p.y - (r.y + r.h / 2)) / (r.h / 2);
  if (Math.max(Math.abs(dx), Math.abs(dy)) < AUTO_ZONE) return hit;
  const side: Side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "bottom" : "top";
  return { itemId: hit.itemId, side };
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
