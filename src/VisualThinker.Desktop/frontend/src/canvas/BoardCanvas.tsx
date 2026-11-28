import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeProps,
  type NodeTypes,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/style.css";
import { memo, useCallback, useEffect, useMemo } from "react";
import { useBoardStore } from "@/store/boardStore";
import { toFlowNodes, type FlowItemNode } from "@/store/flowAdapter";
import { useUiStore } from "@/store/uiStore";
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
  shape: PlaceholderNode,
  sticky: PlaceholderNode,
  image: PlaceholderNode,
};

function Canvas() {
  const doc = useBoardStore((s) => s.doc);
  const selection = useUiStore((s) => s.selection);
  const theme = useUiStore((s) => s.theme);
  const { fitView } = useReactFlow();
  const { onNodesChange, onDragStart, onDragStop } = useFlowChanges();

  const nodes = useMemo(() => toFlowNodes(doc, selection), [doc, selection]);

  const onMoveEnd = useCallback((_e: unknown, viewport: Viewport) => {
    useBoardStore.getState().applySilent((d) => {
      d.canvas.viewport = { x: viewport.x, y: viewport.y, zoom: viewport.zoom };
    });
  }, []);

  // Shift+1 zoom to fit, Shift+2 zoom to selection.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable=true]"))
        return;
      if (e.code === "Digit1") {
        e.preventDefault();
        void fitView({ padding: 32 });
      } else if (e.code === "Digit2") {
        const ids = [...useUiStore.getState().selection];
        if (ids.length === 0) return;
        e.preventDefault();
        void fitView({ nodes: ids.map((id) => ({ id })), padding: 32 });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fitView]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={[]}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onNodeDragStart={onDragStart}
      onNodeDragStop={onDragStop}
      onSelectionDragStart={onDragStart}
      onSelectionDragStop={onDragStop}
      onMoveEnd={onMoveEnd}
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
      {doc.canvas.minimap && <MiniMap position="bottom-right" pannable zoomable />}
    </ReactFlow>
  );
}

export function BoardCanvas() {
  return (
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  );
}
