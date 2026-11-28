import type { Edge, Node } from "@xyflow/react";
import type { DocState, Id, Item } from "@/model/types";

export type FlowItemNode = Node<{ itemId: Id }>;

/** Items that are drawn as React Flow nodes. Connectors become edges (P2); mind maps get their own node in P3. */
export function isNodeItem(item: Item): item is Exclude<Item, { type: "connector" | "mindmap" }> {
  return item.type !== "connector" && item.type !== "mindmap";
}

// Node objects are cached per item reference and selected flag so unchanged items keep the same identity
// across renders (critical for large boards).
const cache = new WeakMap<Item, { selected: FlowItemNode; unselected: FlowItemNode }>();

function build(item: Exclude<Item, { type: "connector" | "mindmap" }>, selected: boolean): FlowItemNode {
  return {
    id: item.id,
    type: item.type,
    position: { x: item.x, y: item.y },
    data: { itemId: item.id },
    width: item.w,
    height: item.h,
    selected,
    draggable: !item.locked,
    selectable: true,
    deletable: false,
  };
}

export function nodeFor(
  item: Exclude<Item, { type: "connector" | "mindmap" }>,
  selected: boolean,
): FlowItemNode {
  let entry = cache.get(item);
  if (!entry) {
    entry = { selected: build(item, true), unselected: build(item, false) };
    cache.set(item, entry);
  }
  return selected ? entry.selected : entry.unselected;
}

/** Nodes in z-order (array order = z-order, last = top). */
export function toFlowNodes(doc: DocState, selection: ReadonlySet<Id>): FlowItemNode[] {
  const nodes: FlowItemNode[] = [];
  for (const id of doc.order) {
    const item = doc.items[id];
    if (item && isNodeItem(item)) nodes.push(nodeFor(item, selection.has(id)));
  }
  return nodes;
}

// Edge objects are cached like nodes. Connectors lay themselves out from the document (ConnectorEdge), so the edge
// only tells React Flow which two nodes it joins.
const edgeCache = new WeakMap<Item, { selected: Edge; unselected: Edge }>();

function buildEdge(item: Extract<Item, { type: "connector" }>, selected: boolean): Edge {
  return {
    id: item.id,
    type: "connector",
    source: item.source.itemId,
    target: item.target.itemId,
    selected,
    selectable: true,
    deletable: false,
    focusable: false,
    reconnectable: false,
  };
}

/** Edges for the connectors whose two ends are node items. */
export function toFlowEdges(doc: DocState, selection: ReadonlySet<Id>): Edge[] {
  const edges: Edge[] = [];
  for (const id of doc.order) {
    const item = doc.items[id];
    if (item?.type !== "connector") continue;
    const src = doc.items[item.source.itemId];
    const tgt = doc.items[item.target.itemId];
    if (!src || !tgt || !isNodeItem(src) || !isNodeItem(tgt)) continue;
    let entry = edgeCache.get(item);
    if (!entry) {
      entry = { selected: buildEdge(item, true), unselected: buildEdge(item, false) };
      edgeCache.set(item, entry);
    }
    edges.push(selection.has(id) ? entry.selected : entry.unselected);
  }
  return edges;
}
