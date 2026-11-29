// Puts imported diagrams on the board: a tree becomes a mind map, a Mermaid flowchart becomes shapes and connectors.
// Each import is one undo step.
import type { ELK, ElkNode } from "elkjs/lib/elk-api";
import { getMeasurer } from "@/canvas/measurer";
import { ELK_OPTIONS } from "@/features/flowchart/tidy";
import type { FlowGraph } from "@/features/interchange/mermaid";
import type { OutlineNode } from "@/features/interchange/tree";
import { DEFAULT_SIZES, defaultShapeStyleFor } from "@/model/defaults";
import { newId } from "@/model/ids";
import type { Id, MindMapItem, ShapeItem, Topic } from "@/model/types";
import { useBoardStore } from "../boardStore";
import { useUiStore } from "../uiStore";
import { addConnector, setConnectorLabel } from "./connectors";
import { growShapes } from "./items";

const label = (text: string) => (text === "" ? [] : [{ t: text }]);

/** A mind map built from a tree, its root centred on (cx, cy). Pure: nothing is added to the board. */
export function buildMindMap(tree: OutlineNode, cx: number, cy: number): MindMapItem {
  const topics: Record<Id, Topic> = {};
  const add = (node: OutlineNode, parentId: Id | null, order: number): Id => {
    const id = newId();
    topics[id] = { id, parentId, order, label: label(node.text) };
    node.children.forEach((c, i) => add(c, id, i));
    return id;
  };
  const rootId = add(tree, null, 0);
  return { id: newId(), type: "mindmap", x: Math.round(cx), y: Math.round(cy), layout: "balanced", rootId, topics };
}

/** Adds the mind map and selects it. Returns its id. */
export function importMindMap(tree: OutlineNode, cx: number, cy: number): Id {
  const map = buildMindMap(tree, cx, cy);
  useBoardStore.getState().apply("Import mind map", (d) => {
    d.items[map.id] = map;
    d.order.push(map.id);
  });
  useUiStore.getState().setSelection(new Set([map.id]));
  return map.id;
}

/** Top-left positions for every node, layered by ELK in the graph's direction. */
export async function layoutGraph(elk: Pick<ELK, "layout">, graph: FlowGraph): Promise<Record<Id, { x: number; y: number }>> {
  const known = new Set(graph.nodes.map((n) => n.id));
  const root: ElkNode = {
    id: "root",
    layoutOptions: ELK_OPTIONS(graph.direction === "LR" ? "RIGHT" : "DOWN"),
    children: graph.nodes.map((n) => ({ id: n.id, ...DEFAULT_SIZES[n.kind] })),
    edges: graph.edges
      .filter((e) => known.has(e.from) && known.has(e.to) && e.from !== e.to)
      .map((e, i) => ({ id: `e${i}`, sources: [e.from], targets: [e.to] })),
  };
  const laid = await elk.layout(root);
  const out: Record<Id, { x: number; y: number }> = {};
  for (const n of laid.children ?? []) out[n.id] = { x: n.x ?? 0, y: n.y ?? 0 };
  return out;
}

/**
 * Adds a flowchart centred on (cx, cy) and selects its shapes. Returns how many shapes and connectors were added.
 * Layout runs first (async); the board changes in one undo step.
 */
export async function importFlowchart(
  elk: Pick<ELK, "layout">,
  graph: FlowGraph,
  cx: number,
  cy: number,
): Promise<{ shapes: number; connectors: number }> {
  const positions = await layoutGraph(elk, graph);
  const xs = graph.nodes.map((n) => positions[n.id]?.x ?? 0);
  const ys = graph.nodes.map((n) => positions[n.id]?.y ?? 0);
  const right = Math.max(...graph.nodes.map((n, i) => xs[i]! + DEFAULT_SIZES[n.kind].w));
  const bottom = Math.max(...graph.nodes.map((n, i) => ys[i]! + DEFAULT_SIZES[n.kind].h));
  const dx = cx - (Math.min(...xs) + right) / 2;
  const dy = cy - (Math.min(...ys) + bottom) / 2;

  const store = useBoardStore.getState();
  const ids = new Map<string, Id>();
  let connectors = 0;
  store.beginGesture();
  try {
    useBoardStore.getState().apply("Import flowchart", (d) => {
      for (const n of graph.nodes) {
        const id = newId();
        ids.set(n.id, id);
        const size = DEFAULT_SIZES[n.kind];
        const shape: ShapeItem = {
          id,
          type: "shape",
          kind: n.kind,
          x: Math.round((positions[n.id]?.x ?? 0) + dx),
          y: Math.round((positions[n.id]?.y ?? 0) + dy),
          w: size.w,
          h: size.h,
          style: defaultShapeStyleFor(n.kind),
          label: label(n.text),
          autoGrow: true,
        };
        d.items[id] = shape;
        d.order.push(id);
      }
      growShapes(d, [...ids.values()], getMeasurer());
    });
    for (const e of graph.edges) {
      const from = ids.get(e.from);
      const to = ids.get(e.to);
      if (!from || !to) continue;
      const cid = addConnector(
        { itemId: from },
        { itemId: to },
        { strokeStyle: e.dashed ? "dashed" : "solid", end: e.arrow ? "arrow" : "none", routing: "elbow" },
      );
      if (!cid) continue;
      connectors++;
      if (e.text) setConnectorLabel(cid, label(e.text));
    }
  } finally {
    useBoardStore.getState().endGesture("Import flowchart");
  }
  useUiStore.getState().setSelection(new Set(ids.values()));
  return { shapes: ids.size, connectors };
}
