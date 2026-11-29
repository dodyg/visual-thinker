import type { ColorRef, ConnectorEnd, ConnectorItem, Id, Label, ShapeKind, Side } from "@/model/types";
import { attachRect, facingSide, placeWithSideAt } from "@/geometry/connectorLayout";
import { anchorPoint, faces, type Point } from "@/geometry/connectors";
import { DEFAULT_SIZES } from "@/model/defaults";
import { newId } from "@/model/ids";
import { addShape, snap } from "./items";
import { useBoardStore } from "../boardStore";

/** Shapes that mean "flowchart": connectors touching one default to elbow routing. */
export const FLOWCHART_KINDS: ReadonlySet<ShapeKind> = new Set([
  "diamond",
  "pill",
  "parallelogram",
  "document",
  "smallCircle",
  "cylinder",
]);

export type ConnectorStyle = Partial<
  Pick<ConnectorItem, "routing" | "start" | "end" | "stroke" | "strokeWidth" | "strokeStyle">
>;

export interface EndRef {
  itemId: Id;
  /** Pinned side; absent = automatic. */
  side?: Side;
}

const toEnd = (e: EndRef): ConnectorEnd =>
  e.side ? { itemId: e.itemId, side: e.side } : { itemId: e.itemId };

/**
 * Creates a connector between two items (one undo step) and returns its id, or null when it cannot be made (same
 * item, a missing end, or one that cannot be attached to). Defaults follow the plan: elbow when either end is a
 * flowchart shape, else straight; an arrow at the target; the source shape's stroke colour.
 */
export function addConnector(source: EndRef, target: EndRef, style: ConnectorStyle = {}): Id | null {
  const { doc } = useBoardStore.getState();
  const s = doc.items[source.itemId];
  const t = doc.items[target.itemId];
  if (!s || !t || s.id === t.id) return null;
  const attachable = (i: typeof s) => i.type === "shape" || i.type === "sticky" || i.type === "image";
  if (!attachable(s) || !attachable(t)) return null;

  const flowchart = (i: typeof s) => i.type === "shape" && FLOWCHART_KINDS.has(i.kind);
  const stroke: ColorRef = s.type === "shape" && s.style.stroke !== "none" ? s.style.stroke : "slate.strong";
  const id = newId();
  const item: ConnectorItem = {
    id,
    type: "connector",
    source: toEnd(source),
    target: toEnd(target),
    routing: flowchart(s) || flowchart(t) ? "elbow" : "straight",
    start: "none",
    end: "arrow",
    stroke,
    strokeWidth: 2,
    strokeStyle: "solid",
    ...style,
  };
  useBoardStore.getState().apply("Add connector", (d) => {
    d.items[id] = item;
    d.order.push(id);
  });
  return id;
}

/** Moves one end of a connector to another item and/or side (one undo step). A side-less target is automatic. */
export function reconnectEnd(id: Id, end: "source" | "target", to: EndRef): boolean {
  const { doc } = useBoardStore.getState();
  const c = doc.items[id];
  const other = c?.type === "connector" ? c[end === "source" ? "target" : "source"] : null;
  const dest = doc.items[to.itemId];
  if (c?.type !== "connector" || !other || !dest) return false;
  if (dest.type !== "shape" && dest.type !== "sticky" && dest.type !== "image") return false;
  if (dest.id === other.itemId) return false; // would connect an item to itself
  const next = toEnd(to);
  const cur = c[end];
  if (cur.itemId === next.itemId && cur.side === next.side) return false;
  useBoardStore.getState().apply("Reconnect", (d) => {
    const item = d.items[id];
    if (item?.type === "connector") item[end] = next;
  });
  return true;
}

/** Changes the look of connectors (one undo step). */
export function updateConnectors(ids: Iterable<Id>, patch: ConnectorStyle): void {
  const list = [...ids];
  useBoardStore.getState().apply("Change connector", (d) => {
    for (const id of list) {
      const item = d.items[id];
      if (item?.type === "connector") Object.assign(item, patch);
    }
  });
}

/**
 * After shapes were moved: drops the pinned side of a connector end that now points away from the other end (the line
 * would run back through its own shape), so the connector picks its sides automatically again. Joins the move's gesture.
 */
export function releaseBackwardPins(moved: ReadonlySet<Id>): void {
  useBoardStore.getState().apply("Reroute connectors", (d) => {
    for (const item of Object.values(d.items)) {
      if (item.type !== "connector") continue;
      if (!moved.has(item.source.itemId) && !moved.has(item.target.itemId)) continue;
      const src = attachRect(d.items[item.source.itemId]);
      const tgt = attachRect(d.items[item.target.itemId]);
      if (!src || !tgt) continue;
      const { side: sa } = item.source;
      const { side: ta } = item.target;
      const backwards = (side: Side | undefined, own: typeof src, other: typeof src) =>
        !!side &&
        !faces(anchorPoint(own, side), side, { x: other.x + other.w / 2, y: other.y + other.h / 2 });
      const dropSource = backwards(sa, src, tgt);
      const dropTarget = backwards(ta, tgt, src);
      if (dropSource) delete item.source.side;
      if (dropTarget) delete item.target.side;
    }
  });
}

/** Removes the pin from an end so it picks its side automatically again. */
export function unpinEnd(id: Id, end: "source" | "target"): void {
  useBoardStore.getState().apply("Unpin connector end", (d) => {
    const item = d.items[id];
    if (item?.type === "connector") delete item[end].side;
  });
}

/**
 * Sets a connector's label text. A new label goes at `t` (default: the middle); an existing one keeps its position.
 * An emptied label stays (so typing can continue) until `removeEmptyLabel` runs when editing ends.
 */
export function setConnectorLabel(id: Id, text: Label, t = 0.5): void {
  useBoardStore.getState().apply("Edit label", (d) => {
    const item = d.items[id];
    if (item?.type === "connector") item.label = { text, t: item.label?.t ?? t };
  });
}

/** Drops a connector's label when it has no text. */
export function removeEmptyLabel(id: Id): void {
  const c = useBoardStore.getState().doc.items[id];
  if (c?.type !== "connector" || !c.label || !c.label.text.every((r) => r.t === "")) return;
  useBoardStore.getState().apply("Edit label", (d) => {
    const item = d.items[id];
    if (item?.type === "connector") delete item.label;
  });
}

/** Moves a connector's label along its route (one undo step). */
export function setConnectorLabelT(id: Id, t: number): void {
  useBoardStore.getState().apply("Move label", (d) => {
    const item = d.items[id];
    if (item?.type === "connector" && item.label)
      item.label.t = Math.round(Math.min(1, Math.max(0, t)) * 1000) / 1000;
  });
}

/** Shapes the drop picker offers (the sticky note joins in P3). */
export const PICKER_KINDS: readonly ShapeKind[] = [
  "rectangle",
  "roundedRectangle",
  "ellipse",
  "diamond",
  "pill",
  "parallelogram",
];

/**
 * A connector end was dropped on empty canvas and a shape was picked: creates the shape so its facing side touches the
 * drop point, joins it to the start item, and returns the new shape's id (null when the start item is gone). The shape
 * and the connector are one undo step.
 */
export function addShapeAndConnect(from: EndRef, drop: Point, kind: ShapeKind): Id | null {
  const { doc } = useBoardStore.getState();
  const rect = attachRect(doc.items[from.itemId]);
  if (!rect) return null;
  const size = DEFAULT_SIZES[kind];
  const side = facingSide(rect, from.side, drop);
  const at = placeWithSideAt(drop, size, side);
  const board = useBoardStore.getState();
  board.beginGesture();
  try {
    // addShape centres on the point it is given and snaps to the grid.
    const id = addShape(kind, snap(at.x) + size.w / 2, snap(at.y) + size.h / 2);
    addConnector(from, { itemId: id, side });
    return id;
  } finally {
    board.endGesture("Add shape and connector");
  }
}
