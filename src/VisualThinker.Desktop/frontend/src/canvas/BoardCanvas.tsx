import { useApi } from "@/rpc/api";
import { LIBRARY_DRAG, useLibrary } from "@/features/library/library";
import { applyFilter } from "@/features/filter/filter";
import { FilterPanel } from "@/features/filter/FilterPanel";
import { BoardSearch } from "@/features/search/BoardSearch";
import { useT } from "@/features/i18n/i18n";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeTypes,
  type FinalConnectionState,
  type NodeTypes,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/style.css";
import { useCallback, useEffect, useMemo } from "react";
import { NEUTRALS } from "@/features/color/palette";
import { useBoardStore } from "@/store/boardStore";
import { toFlowEdges, toFlowNodes } from "@/store/flowAdapter";
import { useUiStore } from "@/store/uiStore";
import { setCanvasCommands } from "@/features/shortcuts/keymap";
import { useBackgroundUri } from "@/features/backgrounds/backgrounds";
import { useClipboardEvents } from "@/features/clipboard/useClipboardEvents";
import { addShape, snap } from "@/store/actions/items";
import { addConnector } from "@/store/actions/connectors";
import type { Side } from "@/model/types";
import { endTargetAt, layoutInDoc } from "@/geometry/connectorLayout";
import { ConnectorEdge } from "./edges/ConnectorEdge";
import { MindMapEdge } from "./edges/MindMapEdge";
import { TopicNode } from "./nodes/TopicNode";
import { StickyNode } from "./nodes/StickyNode";
import { ImageNode } from "./nodes/ImageNode";
import { importImageBlob, isImageFile } from "@/features/images/importImage";
import { StickyToolbar } from "./overlays/StickyToolbar";
import { addSticky } from "@/store/actions/sticky";
import { addMindMap, editTopic } from "@/store/actions/mindmap";
import { completeLink } from "@/store/actions/connectors";
import { SharedDefs } from "@/visuals/defs";
import { AlignmentGuides } from "./overlays/AlignmentGuides";
import { ConnectorGuide } from "./overlays/ConnectorGuide";
import { ItemContextMenu } from "./overlays/ItemContextMenu";
import { FloatingToolbar } from "./overlays/FloatingToolbar";
import { MapToolbar } from "./overlays/MapToolbar";
import { ShapeNode } from "./nodes/ShapeNode";
import { PresentationBar } from "@/features/presentation/PresentationBar";
import { useFlowChanges } from "./useFlowChanges";

const nodeTypes: NodeTypes = {
  shape: ShapeNode,
  sticky: StickyNode,
  image: ImageNode,
  topic: TopicNode,
};

const edgeTypes: EdgeTypes = { connector: ConnectorEdge, mindmapEdge: MindMapEdge };

const isSide = (v: string | null | undefined): v is Side =>
  v === "top" || v === "right" || v === "bottom" || v === "left";

function Canvas() {
  const doc = useBoardStore((s) => s.doc);
  const selection = useUiStore((s) => s.selection);
  const topic = useUiStore((s) => s.topic);
  const theme = useUiStore((s) => s.theme);
  const backdrop = useBackgroundUri(doc.canvas.background);
  useUiStore((s) => s.themeRevision); // redraw when a theme changes the canvas neutrals
  const t = useT();
  const language = useUiStore((s) => s.language);
  const ariaLabels = useMemo(
    () => ({
      "node.a11yDescription.default": t("rf.nodeDesc"),
      "node.a11yDescription.keyboardDisabled": t("rf.nodeDesc"),
      "edge.a11yDescription.default": t("rf.edgeDesc"),
      "controls.ariaLabel": t("rf.controls"),
      "controls.zoomIn.ariaLabel": t("rf.zoomIn"),
      "controls.zoomOut.ariaLabel": t("rf.zoomOut"),
      "controls.fitView.ariaLabel": t("rf.fit"),
      "controls.interactive.ariaLabel": t("rf.interactive"),
      "minimap.ariaLabel": t("rf.minimap"),
      "handle.ariaLabel": t("rf.handle"),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [language],
  );
  const { fitView, fitBounds, screenToFlowPosition } = useReactFlow();
  const { onNodesChange, onDragStart, onDragStop } = useFlowChanges();
  useClipboardEvents();

  // Presenting: the board is read-only, the chrome is hidden, and the view glides from slide to slide.
  const presentation = useUiStore((s) => s.presentation);
  const presenting = presentation !== null;
  const connecting = useUiStore((s) => s.tool === "connector" || s.linkFrom !== null);
  const linking = useUiStore((s) => s.linkFrom !== null);
  const connectorFrom = useUiStore((s) => s.connectorFrom);
  const filter = useUiStore((s) => s.filter);
  const filterKnown = useUiStore((s) => s.filterKnown);
  const editing = useUiStore((s) => s.editing);
  // A presentation shows its slides in full, whatever the editor is filtering.
  const filtered = useMemo(
    () => (presenting ? null : applyFilter(doc, filter, filterKnown, editing)),
    [doc, filter, filterKnown, editing, presenting],
  );
  const nodes = useMemo(() => {
    const flow = toFlowNodes(doc, selection, topic);
    if (!connectorFrom && !filtered?.hidden.size && !filtered?.context.size) return flow;
    return flow.map((n) => {
      if (filtered?.hidden.has(n.id)) return { ...n, hidden: true };
      if (n.id === connectorFrom) return { ...n, className: "connector-source" };
      return filtered?.context.has(n.id) ? { ...n, className: "filter-context" } : n;
    });
  }, [doc, selection, topic, connectorFrom, filtered]);
  const edges = useMemo(() => {
    const flow = toFlowEdges(doc, selection, topic);
    const hidden = filtered?.hidden;
    if (!hidden?.size) return flow;
    return flow.map((e) => (hidden.has(e.source) || hidden.has(e.target) ? { ...e, hidden: true } : e));
  }, [doc, selection, topic, filtered]);

  // Image files dropped on the canvas are sent to the host to be re-encoded, then placed at the drop point (several
  // files fan out so they do not sit on top of each other). Native file drops on Windows arrive differently; see the
  // plan, section 10.
  const api = useApi();
  const onDragOver = useCallback((e: React.DragEvent) => {
    if (
      e.dataTransfer.types.includes(LIBRARY_DRAG) ||
      [...e.dataTransfer.items].some((i) => i.kind === "file")
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  }, []);
  const onDrop = useCallback(
    (e: React.DragEvent) => {
      const component = e.dataTransfer.getData(LIBRARY_DRAG);
      if (component) {
        e.preventDefault();
        void useLibrary
          .getState()
          .insert(component, api, screenToFlowPosition({ x: e.clientX, y: e.clientY }));
        return;
      }
      const files = [...e.dataTransfer.files].filter(isImageFile);
      if (files.length === 0) return;
      e.preventDefault();
      const at = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      void (async () => {
        const board = useBoardStore.getState();
        board.beginGesture();
        try {
          for (const [i, f] of files.entries())
            await importImageBlob(f, { x: at.x + i * 24, y: at.y + i * 24 });
        } finally {
          useBoardStore.getState().endGesture("Add images");
        }
      })();
    },
    [screenToFlowPosition, api],
  );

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
    if (useUiStore.getState().presentation) return; // the show moves the view, the board's saved view stays as it was
    const saved = useBoardStore.getState().doc.canvas.viewport;
    if (saved.x === viewport.x && saved.y === viewport.y && saved.zoom === viewport.zoom) return;
    useBoardStore.getState().applySilent((d) => {
      d.canvas.viewport = { x: viewport.x, y: viewport.y, zoom: viewport.zoom };
    });
  }, []);

  // Clicking the empty canvas with a creation tool drops a shape there, selects it and starts editing its text.
  const onPaneClick = useCallback(
    (e: React.MouseEvent) => {
      const ui = useUiStore.getState();
      if (ui.linkFrom) {
        ui.setLinkFrom(null);
        return;
      }
      if (ui.tool === "sticky") {
        const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
        const id = addSticky(p.x, p.y);
        ui.setSelection([id]);
        ui.setEditing(id);
        ui.setTool("select");
        return;
      }
      if (ui.tool === "mindmap") {
        const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
        const { mapId, rootId } = addMindMap(snap(p.x), snap(p.y));
        editTopic(mapId, rootId);
        ui.setTool("select");
        return;
      }
      if (ui.tool !== "shape" && ui.tool !== "text") {
        if (ui.selection.size > 0) ui.setSelection([]);
        return;
      }
      const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      const id = addShape(ui.tool === "text" ? "text" : ui.shapeKind, snap(p.x), snap(p.y));
      if (ui.tool === "shape") useLibrary.getState().remember("basic-" + ui.shapeKind);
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
      showRect: (r) => void fitBounds({ x: r.x, y: r.y, width: r.w, height: r.h }, { padding: "6%", duration: 400 }),
    });
    return () => setCanvasCommands(null);
  }, [fitView, fitBounds]);

  return (
    <ItemContextMenu>
      <ReactFlow
        className={connecting ? "connector-mode" : undefined}
        nodes={nodes}
        elevateNodesOnSelect={false}
        edges={edges}
        edgeTypes={edgeTypes}
        onConnect={onConnect}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onConnectEnd={onConnectEnd}
        onEdgeClick={onEdgeClick}
        onEdgeDoubleClick={onEdgeDoubleClick}
        isValidConnection={(c) => c.source !== c.target}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStart={onDragStart}
        onNodeDragStop={onDragStop}
        onNodeClick={(_e, node) => {
          // In link mode the clicked topic or item becomes the other end of the cross-link.
          const data = node.data as { itemId?: string; topicId?: string };
          if (useUiStore.getState().linkFrom && data.itemId) completeLink({ itemId: data.itemId, topicId: data.topicId });
          useUiStore.setState({ toolbarHidden: false });
        }}
        onSelectionDragStart={onDragStart}
        onSelectionDragStop={onDragStop}
        onMoveEnd={onMoveEnd}
        onPaneClick={onPaneClick}
        elevateEdgesOnSelect={false}
        zoomOnDoubleClick={false}
        disableKeyboardA11y
        defaultViewport={doc.canvas.viewport}
        minZoom={0.1}
        maxZoom={4}
        zoomOnScroll={false}
        zoomActivationKeyCode="Control"
        panActivationKeyCode="Space"
        panOnDrag={presenting ? false : [1]}
        selectionOnDrag={!presenting}
        nodesDraggable={!presenting}
        nodesConnectable={!presenting}
        elementsSelectable={!presenting}
        zoomOnPinch={!presenting}
        panOnScroll={!presenting}
        multiSelectionKeyCode="Shift"
        deleteKeyCode={null}
        snapToGrid={false}
        connectionMode={ConnectionMode.Loose}
        forceColorMode={theme}
        ariaLabelConfig={ariaLabels}
        style={{
          backgroundColor: NEUTRALS[theme].canvas,
          backgroundImage: backdrop ? `url("${backdrop}")` : "none",
          backgroundSize: "cover",
          backgroundPosition: "center",
          color: NEUTRALS[theme].text,
        }}
        proOptions={{ hideAttribution: true }}
      >
        {doc.canvas.grid && !presenting && (
          <Background variant={BackgroundVariant.Dots} gap={16} size={1} color={NEUTRALS[theme].gridDot} />
        )}
        {presenting ? (
          <PresentationBar />
        ) : (
          <>
            <AlignmentGuides />
            <ConnectorGuide />
            <FloatingToolbar />
            <MapToolbar />
          </>
        )}
        {linking && (
          <div
            className="bg-background text-foreground absolute top-3 left-1/2 z-10 -translate-x-1/2 rounded-md border px-3 py-1.5 text-sm shadow-md"
            role="status"
            data-testid="link-hint"
          >
            {t("map.linkHint")}
          </div>
        )}
        {!presenting && <StickyToolbar />}
        {doc.canvas.zoomControls && !presenting && (
          <Controls
            position="bottom-right"
            orientation="horizontal"
            showInteractive={false}
            style={{ marginRight: doc.canvas.minimap ? 225 : 15 }}
          />
        )}
        {doc.canvas.minimap && !presenting && <MiniMap position="bottom-right" pannable zoomable />}
      </ReactFlow>
    </ItemContextMenu>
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
      <BoardSearch />
      <FilterPanel />
    </ReactFlowProvider>
  );
}
