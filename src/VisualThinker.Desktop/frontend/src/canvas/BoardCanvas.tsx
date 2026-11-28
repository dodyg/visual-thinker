import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeTypes,
  type FinalConnectionState,
  type NodeProps,
  type NodeTypes,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/style.css";
import { memo, useCallback, useEffect, useMemo } from "react";
import { useBoardStore } from "@/store/boardStore";
import { toFlowEdges, toFlowNodes, type FlowItemNode } from "@/store/flowAdapter";
import { useUiStore } from "@/store/uiStore";
import { setCanvasCommands } from "@/features/shortcuts/keymap";
import { useClipboardEvents } from "@/features/clipboard/useClipboardEvents";
import { addShape, snap } from "@/store/actions/items";
import { addConnector } from "@/store/actions/connectors";
import type { Side } from "@/model/types";
import { endTargetAt, layoutInDoc } from "@/geometry/connectorLayout";
import { ConnectorEdge } from "./edges/ConnectorEdge";
import { SharedDefs } from "@/visuals/defs";
import { AlignmentGuides } from "./overlays/AlignmentGuides";
import { FloatingToolbar } from "./overlays/FloatingToolbar";
import { ShapeNode } from "./nodes/ShapeNode";
import { useFlowChanges } from "./useFlowChanges";

/** Stand-in visual until the real shape/sticky/image nodes arrive (P1-05+). */
const PlaceholderNode = memo(function PlaceholderNode({ width, height, selected }: NodeProps<FlowItemNode>) {
  return (
    <div
      className="rounded-md border-2 bg-white/80"
      style={{ width, height, borderColor: selected ? "#2563eb" : "#94a3b8" }}
    />
  );
});

const nodeTypes: NodeTypes = {
  shape: ShapeNode,
  sticky: PlaceholderNode,
  image: PlaceholderNode,
};

const edgeTypes: EdgeTypes = { connector: ConnectorEdge };

const isSide = (v: string | null | undefined): v is Side =>
  v === "top" || v === "right" || v === "bottom" || v === "left";

function Canvas() {
  const doc = useBoardStore((s) => s.doc);
  const selection = useUiStore((s) => s.selection);
  const theme = useUiStore((s) => s.theme);
  const { fitView, screenToFlowPosition } = useReactFlow();
  const { onNodesChange, onDragStart, onDragStop } = useFlowChanges();
  useClipboardEvents();

  const nodes = useMemo(() => toFlowNodes(doc, selection), [doc, selection]);
  const edges = useMemo(() => toFlowEdges(doc, selection), [doc, selection]);

  // Dragging from a side handle onto another shape creates a connector, pinned to the sides the handles stood for.
  const onConnect = useCallback((c: Connection) => {
    const id = addConnector(
      { itemId: c.source, ...(isSide(c.sourceHandle) ? { side: c.sourceHandle } : {}) },
      { itemId: c.target, ...(isSide(c.targetHandle) ? { side: c.targetHandle } : {}) },
    );
    if (id) useUiStore.getState().setSelection([id]);
  }, []);
  // Released on a shape's body (not on a handle): React Flow reports no connection, so hit-test the drop ourselves.
  // A drop near a side's anchor pins that side. Dropping on empty canvas is handled in P2-04.
  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid || !state.fromNode) return;
      const pt = "changedTouches" in event ? event.changedTouches[0] : event;
      if (!pt) return;
      const hit = endTargetAt(
        useBoardStore.getState().doc,
        screenToFlowPosition({ x: pt.clientX, y: pt.clientY }),
      );
      const side = state.fromHandle?.id;
      const flow = screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
      if (!hit) {
        // Dropped on empty canvas: offer a shape to create and attach there (P2-04).
        useUiStore.getState().setPicker({
          from: state.fromNode.id,
          ...(isSide(side) ? { side } : {}),
          at: flow,
          screen: { x: pt.clientX, y: pt.clientY },
        });
        return;
      }
      const id = addConnector({ itemId: state.fromNode.id, ...(isSide(side) ? { side } : {}) }, hit);
      if (id) useUiStore.getState().setSelection([id]);
    },
    [screenToFlowPosition],
  );
  // Double-click a connector to edit its label; a new label goes where the pointer is.
  const onEdgeDoubleClick = useCallback(
    (e: React.MouseEvent, edge: Edge) => {
      const { doc } = useBoardStore.getState();
      const c = doc.items[edge.id];
      if (c?.type !== "connector") return;
      const layout = layoutInDoc(doc, c);
      const at = layout ? layout.full.nearestT(screenToFlowPosition({ x: e.clientX, y: e.clientY })) : 0.5;
      useUiStore.getState().setSelection([edge.id]);
      useUiStore.setState({
        editing: edge.id,
        labelEditT: c.label ? null : Math.round(at * 1000) / 1000,
        editSeed: null,
      });
    },
    [screenToFlowPosition],
  );
  const onEdgeClick = useCallback((_e: React.MouseEvent, edge: Edge) => {
    useUiStore.getState().setSelection([edge.id]);
  }, []);

  const onMoveEnd = useCallback((_e: unknown, viewport: Viewport) => {
    useBoardStore.getState().applySilent((d) => {
      d.canvas.viewport = { x: viewport.x, y: viewport.y, zoom: viewport.zoom };
    });
  }, []);

  // Clicking the empty canvas with a creation tool drops a shape there, selects it and starts editing its text.
  const onPaneClick = useCallback(
    (e: React.MouseEvent) => {
      const ui = useUiStore.getState();
      if (ui.tool !== "shape" && ui.tool !== "text") {
        if (ui.selection.size > 0) ui.setSelection([]);
        return;
      }
      const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const id = addShape(ui.tool === "text" ? "text" : ui.shapeKind, snap(p.x), snap(p.y));
      ui.setSelection([id]);
      ui.setEditing(id);
      ui.setTool("select");
    },
    [screenToFlowPosition],
  );

  // The shortcut registry (keymap.ts) runs these for Shift+1 and Shift+2.
  useEffect(() => {
    setCanvasCommands({
      zoomToFit: () => void fitView({ padding: 32 }),
      zoomToSelection: () => {
        const ids = [...useUiStore.getState().selection];
        void fitView({ nodes: ids.map((id) => ({ id })), padding: 32 });
      },
    });
    return () => setCanvasCommands(null);
  }, [fitView]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      edgeTypes={edgeTypes}
      onConnect={onConnect}
      onConnectEnd={onConnectEnd}
      onEdgeClick={onEdgeClick}
      onEdgeDoubleClick={onEdgeDoubleClick}
      isValidConnection={(c) => c.source !== c.target}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onNodeDragStart={onDragStart}
      onNodeDragStop={onDragStop}
      onSelectionDragStart={onDragStart}
      onSelectionDragStop={onDragStop}
      onMoveEnd={onMoveEnd}
      onPaneClick={onPaneClick}
      zoomOnDoubleClick={false}
      disableKeyboardA11y
      defaultViewport={doc.canvas.viewport}
      minZoom={0.1}
      maxZoom={4}
      panOnScroll
      zoomOnScroll={false}
      zoomActivationKeyCode="Control"
      panActivationKeyCode="Space"
      panOnDrag={[1]}
      selectionOnDrag
      multiSelectionKeyCode="Shift"
      deleteKeyCode={null}
      snapToGrid={false}
      connectionMode={ConnectionMode.Loose}
      forceColorMode={theme}
      proOptions={{ hideAttribution: true }}
    >
      {doc.canvas.grid && <Background variant={BackgroundVariant.Dots} gap={16} size={1} />}
      <AlignmentGuides />
      <FloatingToolbar />
      {doc.canvas.minimap && <MiniMap position="bottom-right" pannable zoomable />}
    </ReactFlow>
  );
}

export function BoardCanvas() {
  return (
    <ReactFlowProvider>
      {/* The shadow filter that shape visuals reference by id; export embeds its own copy. */}
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <SharedDefs />
      </svg>
      <Canvas />
    </ReactFlowProvider>
  );
}
