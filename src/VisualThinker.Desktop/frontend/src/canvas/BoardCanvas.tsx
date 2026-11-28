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
import { setCanvasCommands } from "@/features/shortcuts/keymap";
import { useClipboardEvents } from "@/features/clipboard/useClipboardEvents";
import { addShape, snap } from "@/store/actions/items";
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

function Canvas() {
  const doc = useBoardStore((s) => s.doc);
  const selection = useUiStore((s) => s.selection);
  const theme = useUiStore((s) => s.theme);
  const { fitView, screenToFlowPosition } = useReactFlow();
  const { onNodesChange, onDragStart, onDragStop } = useFlowChanges();
  useClipboardEvents();

  const nodes = useMemo(() => toFlowNodes(doc, selection), [doc, selection]);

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
      edges={[]}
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
