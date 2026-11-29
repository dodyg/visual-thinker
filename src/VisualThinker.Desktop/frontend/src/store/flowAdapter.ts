import type { Edge, Node } from "@xyflow/react";
import type { DocState, Id, Item, MindMapItem } from "@/model/types";
import { getMeasurer } from "@/canvas/measurer";
import { absoluteRect, branchEdges, mapLayout } from "@/features/mindmap/geometry";
import { topicKey } from "./uiStore";

export type FlowItemNode = Node<{ itemId: Id; topicId?: Id }>;

export type SelectedTopic = { mapId: Id; topicId: Id } | null;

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
export function toFlowNodes(
  doc: DocState,
  selection: ReadonlySet<Id>,
  topic: SelectedTopic = null,
): FlowItemNode[] {
  const nodes: FlowItemNode[] = [];
  for (const id of doc.order) {
    const item = doc.items[id];
    if (!item) continue;
    if (isNodeItem(item)) nodes.push(nodeFor(item, selection.has(id)));
    else if (item.type === "mindmap")
      nodes.push(...mapNodes(item, topic?.mapId === id ? topic.topicId : null));
  }
  return nodes;
}

// A mind map expands to one node per visible topic (id "mapId:topicId") and one edge per branch. Results are cached
// per map object and selected topic, so an unchanged map keeps node identity.
const mapCache = new WeakMap<MindMapItem, Map<Id | "", { nodes: FlowItemNode[]; edges: Edge[] }>>();

function mapEntry(map: MindMapItem, selectedTopic: Id | null) {
  let byTopic = mapCache.get(map);
  if (!byTopic) mapCache.set(map, (byTopic = new Map()));
  const key = selectedTopic ?? "";
  let entry = byTopic.get(key);
  if (!entry) {
    const rects = mapLayout(map, getMeasurer());
    const nodes: FlowItemNode[] = [];
    for (const [tid, r] of rects) {
      const abs = absoluteRect(map, r);
      nodes.push({
        id: topicKey(map.id, tid),
        type: "topic",
        position: { x: abs.x, y: abs.y },
        data: { itemId: map.id, topicId: tid },
        width: abs.w,
        height: abs.h,
        selected: tid === selectedTopic,
        // Only the root drags (moving the whole map); other topics re-parent through their own pointer handling.
        draggable: tid === map.rootId && !map.locked,
        selectable: true,
        deletable: false,
        connectable: false,
      });
    }
    const edges: Edge[] = branchEdges(map, rects).map((e) => ({
      id: `${topicKey(map.id, e.childId)}:edge`,
      type: "mindmapEdge",
      source: topicKey(map.id, e.parentId),
      target: topicKey(map.id, e.childId),
      selectable: false,
      focusable: false,
      deletable: false,
      reconnectable: false,
    }));
    entry = { nodes, edges };
    byTopic.set(key, entry);
  }
  return entry;
}

const mapNodes = (map: MindMapItem, selectedTopic: Id | null) => mapEntry(map, selectedTopic).nodes;

// Edge objects are cached like nodes. Connectors lay themselves out from the document (ConnectorEdge), so the edge
// only tells React Flow which two nodes it joins.
const edgeCache = new WeakMap<Item, { selected: Edge; unselected: Edge }>();

function buildEdge(item: Extract<Item, { type: "connector" }>, selected: boolean, source: Id, target: Id): Edge {
  return {
    id: item.id,
    type: "connector",
    source,
    target,
    selected,
    selectable: true,
    deletable: false,
    focusable: false,
    reconnectable: false,
  };
}

/** The flow node a connector end joins: the item's node, or the visible topic node for an end on a mind map topic. */
function endNodeId(item: Item, end: { itemId: Id; topicId?: Id }): string | null {
  if (end.topicId === undefined) return isNodeItem(item) ? end.itemId : null;
  if (item.type !== "mindmap") return null;
  const rects = mapLayout(item, getMeasurer());
  let id: Id | null = end.topicId;
  while (id !== null && !rects.has(id)) id = item.topics[id]?.parentId ?? null;
  return id === null ? null : topicKey(item.id, id);
}

/** Edges for the connectors whose two ends are node items or mind map topics. */
export function toFlowEdges(doc: DocState, selection: ReadonlySet<Id>, topic: SelectedTopic = null): Edge[] {
  const edges: Edge[] = [];
  for (const id of doc.order) {
    const item = doc.items[id];
    if (item?.type === "mindmap") {
      edges.push(...mapEntry(item, topic?.mapId === id ? topic.topicId : null).edges);
      continue;
    }
    if (item?.type !== "connector") continue;
    const src = doc.items[item.source.itemId];
    const tgt = doc.items[item.target.itemId];
    if (!src || !tgt) continue;
    const linksTopic = item.source.topicId !== undefined || item.target.topicId !== undefined;
    if (linksTopic) {
      // An end on a mind map topic joins that topic's node (or its nearest visible ancestor when it is collapsed away).
      const from = endNodeId(src, item.source);
      const to = endNodeId(tgt, item.target);
      if (from && to) edges.push(buildEdge(item, selection.has(id), from, to));
      continue;
    }
    if (!isNodeItem(src) || !isNodeItem(tgt)) continue;
    let entry = edgeCache.get(item);
    if (!entry) {
      entry = {
        selected: buildEdge(item, true, item.source.itemId, item.target.itemId),
        unselected: buildEdge(item, false, item.source.itemId, item.target.itemId),
      };
      edgeCache.set(item, entry);
    }
    edges.push(selection.has(id) ? entry.selected : entry.unselected);
  }
  return edges;
}
