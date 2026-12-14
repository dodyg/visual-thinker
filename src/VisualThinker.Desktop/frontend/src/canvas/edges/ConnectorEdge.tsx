import { EdgeLabelRenderer, EdgeToolbar, useReactFlow, type EdgeProps } from "@xyflow/react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Choice } from "@/components/Choice";
import { RowLabel, TOOLBAR_PANEL } from "@/components/ToolbarRow";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HUE_ORDER, HUE_TABLE } from "@/features/color/palette";
import { useT, type StringKey } from "@/features/i18n/i18n";
import {
  attachRect,
  endRect,
  reconnectTargetAt,
  layoutBounds,
  layoutConnector,
  layoutInDoc,
  obstacleRects,
  type ConnectorLayout,
} from "@/geometry/connectorLayout";
import type { Point } from "@/geometry/connectors";
import type { ConnectorItem, EndMarker, Hue } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { labelBox, LABEL_MAX_WIDTH } from "@/geometry/connectorLabel";
import { FONT_STACK, LINE_HEIGHT, SIZE_PX } from "@/geometry/text";
import { resolveTextColor } from "@/features/color/resolve";
import { readEditorText } from "@/canvas/overlays/TextEditor";
import { getMeasurer } from "@/canvas/measurer";
import {
  reconnectEnd,
  removeEmptyLabel,
  setConnectorLabel,
  setConnectorBend,
  setConnectorLabelT,
  unpinEnd,
  updateConnectors,
} from "@/store/actions/connectors";
import { useUiStore } from "@/store/uiStore";
import { ConnectorVisual } from "@/visuals/ConnectorVisual";

const HIT_WIDTH = 12;
/** Screen px the connector toolbar needs above the route (its height plus a gap). */
const TOOLBAR_ROOM = 180;
const MARKERS: EndMarker[] = ["none", "arrow", "triangle", "circle", "diamond"];

interface DragState {
  end: "source" | "target";
  point: Point;
}

/** Layout while an end is being dragged: it follows the pointer, and snaps to the item or side it is over. */
function previewLayout(c: ConnectorItem, drag: DragState): ConnectorLayout | null {
  const { doc } = useBoardStore.getState();
  const hit = reconnectTargetAt(doc, drag.point);
  const fixedEnd = drag.end === "source" ? c.target : c.source;
  const fixed = endRect(doc.items[fixedEnd.itemId], fixedEnd);
  if (!fixed) return null;
  const moving = hit
    ? { rect: attachRect(doc.items[hit.itemId]), side: hit.side }
    : { rect: { x: drag.point.x, y: drag.point.y, w: 0, h: 0 }, side: undefined };
  if (!moving.rect) return null;
  const spec = {
    routing: c.routing,
    start: c.start,
    end: c.end,
    strokeWidth: c.strokeWidth,
    source: drag.end === "source" ? { side: moving.side } : c.source,
    target: drag.end === "target" ? { side: moving.side } : c.target,
  };
  const sourceMoving = drag.end === "source";
  const src = sourceMoving ? moving.rect : fixed;
  const tgt = sourceMoving ? fixed : moving.rect;
  const obstacles = c.routing === "elbow" ? obstacleRects(doc.items,
    sourceMoving ? hit?.itemId : fixedEnd.itemId, sourceMoving ? fixedEnd.itemId : hit?.itemId, src, tgt) : [];
  return layoutConnector(spec, src, tgt, obstacles);
}

function EndHandle({
  at,
  end,
  connectorId,
  onDrag,
}: {
  at: Point;
  end: "source" | "target";
  connectorId: string;
  onDrag: (d: DragState | null) => void;
}) {
  const { screenToFlowPosition } = useReactFlow();
  const flow = (e: React.PointerEvent) => screenToFlowPosition({ x: e.clientX, y: e.clientY });
  return (
    <circle
      cx={at.x}
      cy={at.y}
      r={6}
      fill="#fff"
      stroke="#2563eb"
      strokeWidth={2}
      style={{ pointerEvents: "all", cursor: "grab" }}
      data-testid={`connector-end-${end}`}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        useBoardStore.getState().beginGesture();
        onDrag({ end, point: flow(e) });
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) onDrag({ end, point: flow(e) });
      }}
      onPointerUp={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        e.currentTarget.releasePointerCapture(e.pointerId);
        useBoardStore.getState().endGesture("Reconnect");
        const hit = reconnectTargetAt(useBoardStore.getState().doc, flow(e));
        onDrag(null);
        if (hit) reconnectEnd(connectorId, end, hit);
      }}
    />
  );
}

/** contentEditable overlay for a connector label, centred on the label spot; one editing session = one undo step. */
function LabelEditor({ c, layout }: { c: ConnectorItem; layout: ConnectorLayout }) {
  const tr = useT();
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const theme = useUiStore((s) => s.theme);
  useUiStore((s) => s.themeRevision); // redraw when a theme changes the canvas neutrals
  const labelEditT = useUiStore((s) => s.labelEditT);
  const t = c.label?.t ?? labelEditT ?? 0.5;
  const at = layout.full.labelPoint(t);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    useBoardStore.getState().beginGesture();
    const cur = useBoardStore.getState().doc.items[c.id];
    const existing = cur?.type === "connector" ? cur.label : undefined;
    if (!existing) setConnectorLabel(c.id, [], useUiStore.getState().labelEditT ?? 0.5);
    el.textContent = existing?.text.map((r) => r.t).join("") ?? "";
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    // Opening on mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    removeEmptyLabel(c.id);
    useBoardStore.getState().endGesture("Edit label");
    useUiStore.setState({ editing: null, labelEditT: null });
  };
  // If the editor unmounts for another reason (connector deleted), still close the gesture.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => finish(), []);

  return (
    <EdgeLabelRenderer>
      <div
        ref={ref}
        className="nodrag nopan nowheel"
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        dir="auto"
        role="textbox"
        aria-label={tr("a11y.connectorLabel")}
        data-testid="label-editor"
        spellCheck={false}
        onInput={() => {
          const el = ref.current;
          if (!el) return;
          const value = readEditorText(el);
          setConnectorLabel(c.id, value === "" ? [] : [{ t: value }]);
        }}
        onKeyDown={(e) => {
          e.stopPropagation(); // typing must not trigger canvas shortcuts
          if (e.key === "Escape" || e.key === "Enter") {
            e.preventDefault();
            finish();
          } else if ((e.ctrlKey || e.metaKey) && ["z", "y"].includes(e.key.toLowerCase())) {
            e.preventDefault(); // one undo step per editing session
          }
        }}
        onBlur={finish}
        style={{
          position: "absolute",
          transform: `translate(-50%, -50%) translate(${at.x}px, ${at.y}px)`,
          minWidth: 24,
          maxWidth: LABEL_MAX_WIDTH + 16,
          padding: "3px 6px",
          borderRadius: 4,
          outline: "2px solid #2563eb",
          background: theme === "dark" ? "#1C1D22" : "#FAFAF7",
          color: resolveTextColor("none", undefined, theme),
          fontFamily: FONT_STACK.inter,
          fontSize: SIZE_PX.M,
          lineHeight: LINE_HEIGHT,
          textAlign: "center",
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          pointerEvents: "all",
          cursor: "text",
        }}
      />
    </EdgeLabelRenderer>
  );
}

function ConnectorToolbarContent({ c }: { c: ConnectorItem }) {
  const t = useT();
  const marker = (which: "start" | "end", label: StringKey) => (
    <Select value={c[which]} onValueChange={(v) => updateConnectors([c.id], { [which]: v as EndMarker })}>
      <SelectTrigger size="sm" aria-label={t(label)} data-testid={`marker-${which}`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {MARKERS.map((m) => (
          <SelectItem key={m} value={m}>
            {t(`marker.${m}` as StringKey)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  return (
    <div
      className={TOOLBAR_PANEL}
      data-testid="connector-toolbar"
      role="toolbar"
      aria-label={t("conn.format")}
    >
      <RowLabel>{t("conn.rowColour")}</RowLabel>
      <div className="grid w-fit grid-cols-10 gap-1.5" role="group" aria-label={t("fmt.color")}>
        {HUE_ORDER.map((hue: Hue) => (
          <button
            key={hue}
            type="button"
            className="size-5 justify-self-center rounded-full border"
            style={{ background: HUE_TABLE[hue].base }}
            aria-label={hue}
            title={hue}
            data-testid={`conn-hue-${hue}`}
            onClick={() => updateConnectors([c.id], { stroke: `${hue}.strong` })}
          />
        ))}
      </div>
      <RowLabel>{t("conn.rowRoute")}</RowLabel>
      <div>
        <Choice
          value={c.routing}
          label={t("conn.routing")}
          testId="conn-routing"
          onChange={(v) => updateConnectors([c.id], { routing: v })}
          options={[
            { value: "straight", content: "╱", label: t("conn.straight") },
            { value: "curved", content: "∿", label: t("conn.curved") },
            { value: "elbow", content: "⌐", label: t("conn.elbow") },
          ]}
        />
        {c.bend && (
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground ms-2 text-xs underline"
            data-testid="conn-reset-route"
            onClick={() => setConnectorBend(c.id, undefined)}
          >
            {t("conn.resetRoute")}
          </button>
        )}
      </div>
      <RowLabel>{t("conn.rowEnds")}</RowLabel>
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground text-xs">{t("conn.startShort")}</span>
        {marker("start", "conn.start")}
        <span className="text-muted-foreground ms-1 text-xs">{t("conn.endShort")}</span>
        {marker("end", "conn.end")}
      </div>
      <RowLabel>{t("conn.rowLine")}</RowLabel>
      <div className="flex items-center gap-2">
        <Choice
          value={String(c.strokeWidth) as "1" | "2" | "3" | "4"}
          label={t("fmt.strokeWidth")}
          testId="conn-stroke-width"
          onChange={(v) =>
            updateConnectors([c.id], { strokeWidth: Number(v) as ConnectorItem["strokeWidth"] })
          }
          options={(["1", "2", "3", "4"] as const).map((v) => ({ value: v, content: v, label: `${v} px` }))}
        />
        <Choice
          value={c.strokeStyle}
          label={t("fmt.strokeStyle")}
          testId="conn-stroke-style"
          onChange={(v) => updateConnectors([c.id], { strokeStyle: v })}
          options={[
            { value: "solid", content: "—", label: t("fmt.solid") },
            { value: "dashed", content: "- -", label: t("fmt.dashed") },
            { value: "dotted", content: "···", label: t("fmt.dotted") },
          ]}
        />
      </div>
      {(c.source.side || c.target.side) && (
        <>
          <RowLabel>{t("conn.rowSides")}</RowLabel>
          <div>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground text-xs underline"
              data-testid="conn-unpin"
              onClick={() => {
                if (c.source.side) unpinEnd(c.id, "source");
                if (c.target.side) unpinEnd(c.id, "target");
              }}
            >
              {t("conn.unpin")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * A connector on the canvas. It computes its own route from the live rects of the items it joins (floating edge), so
 * it follows them as they move or resize, and honours pinned sides. Endpoints of the selected connector can be dragged
 * onto another item (reattach) or near a side's anchor (pin that side).
 */
export const ConnectorEdge = memo(function ConnectorEdge({ id, selected }: EdgeProps) {
  const connector = useBoardStore((s) => s.doc.items[id]);
  const c = connector?.type === "connector" ? connector : null;
  const srcItem = useBoardStore((s) => (c ? s.doc.items[c.source.itemId] : undefined));
  const tgtItem = useBoardStore((s) => (c ? s.doc.items[c.target.itemId] : undefined));
  const routingItems = useBoardStore((s) => c?.routing === "elbow" ? s.doc.items : null);
  const theme = useUiStore((s) => s.theme);
  useUiStore((s) => s.themeRevision); // redraw when a theme changes the canvas neutrals
  const [drag, setDrag] = useState<DragState | null>(null);
  const [labelT, setLabelT] = useState<number | null>(null); // while the label is being dragged
  const [bendDrag, setBendDrag] = useState<Point | null>(null); // while the route is being dragged
  const bendStart = useRef<{ x: number; y: number } | null>(null); // pointer-down position, until the drag starts
  const editing = useUiStore((s) => s.editing === id);
  const { screenToFlowPosition, getViewport } = useReactFlow();

  const rest = useMemo(() => {
    const shown = c && bendDrag ? { ...c, bend: bendDrag } : c;
    if (shown && routingItems) return layoutInDoc({ items: routingItems }, shown);
    const src = shown ? endRect(srcItem, shown.source) : null;
    const tgt = shown ? endRect(tgtItem, shown.target) : null;
    return shown && src && tgt ? layoutConnector(shown, src, tgt) : null;
  }, [c, srcItem, tgtItem, routingItems, bendDrag]);

  if (!c) return null;
  const layout = drag ? (previewLayout(c, drag) ?? rest) : rest;
  if (!layout) return null;
  const mid = layout.full.labelPoint(0.5);
  const labelRect = c.label
    ? (labelBox(c.label.text, layout.full, labelT ?? c.label.t, getMeasurer())?.rect ?? null)
    : null;
  // The toolbar sits above the whole route (not on its middle), so it never covers the line or its end handles.
  const bounds = layoutBounds(layout, c.strokeWidth);
  // ... and above the two items it joins, so it does not cover them (a short link between side-by-side shapes would
  // otherwise put the toolbar over their top halves).
  const joinedRects = [endRect(srcItem, c.source), endRect(tgtItem, c.target)].flatMap((r) => (r ? [r] : []));
  const toolbarTop = Math.min(bounds.y, ...joinedRects.map((r) => r.y));
  const toolbarBottom = Math.max(bounds.y + bounds.h, ...joinedRects.map((r) => r.y + r.h));
  // With no room above (the route is near the top of the view), the toolbar goes below instead of running off screen.
  const view = selected ? getViewport() : { x: 0, y: 0, zoom: 1 };
  const below = toolbarTop * view.zoom + view.y < TOOLBAR_ROOM;

  return (
    <g data-testid={`connector-${id}`} data-routing={c.routing}>
      {selected && (
        <path
          d={layout.full.d}
          fill="none"
          stroke="#2563eb"
          strokeOpacity={0.3}
          strokeWidth={c.strokeWidth + 6}
          strokeLinejoin="round"
        />
      )}
      <ConnectorVisual
        connector={c.label && labelT !== null ? { ...c, label: { ...c.label, t: labelT } } : c}
        layout={layout}
        theme={theme}
        measurer={getMeasurer()}
        hideLabel={editing}
      />
      {/* Wide invisible path so a thin line is easy to click. */}
      <path
        d={layout.full.d}
        fill="none"
        stroke="transparent"
        strokeWidth={HIT_WIDTH}
        className="nopan"
        style={{ pointerEvents: "stroke", cursor: bendDrag ? "grabbing" : undefined }}
        data-testid={`connector-hit-${id}`}
        // Dragging the line bends its route through the pointer; both ends stay attached. A plain click still selects.
        onPointerDown={(e) => {
          if (e.button !== 0 || editing) return;
          bendStart.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const start = bendStart.current;
          if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          if (!bendDrag && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) return;
          if (!bendDrag) useBoardStore.getState().beginGesture();
          setBendDrag(screenToFlowPosition({ x: e.clientX, y: e.clientY }));
        }}
        onPointerUp={(e) => {
          if (!bendStart.current) return;
          bendStart.current = null;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
          if (!bendDrag) return;
          const bend = screenToFlowPosition({ x: e.clientX, y: e.clientY });
          setBendDrag(null);
          setConnectorBend(id, bend);
          useBoardStore.getState().endGesture("Bend connector");
        }}
      />
      {selected && c.label && !editing && labelRect && (
        // Grab the label of the selected connector to slide it along the route.
        <rect
          x={labelRect.x}
          y={labelRect.y}
          width={labelRect.w}
          height={labelRect.h}
          fill="transparent"
          style={{ pointerEvents: "all", cursor: "grab" }}
          data-testid="connector-label-grip"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            setLabelT(c.label!.t);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              setLabelT(layout.full.nearestT(screenToFlowPosition({ x: e.clientX, y: e.clientY })));
          }}
          onPointerUp={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            e.currentTarget.releasePointerCapture(e.pointerId);
            const t = layout.full.nearestT(screenToFlowPosition({ x: e.clientX, y: e.clientY }));
            setLabelT(null);
            setConnectorLabelT(id, t);
          }}
        />
      )}
      {selected && (
        <EdgeLabelRenderer>
          {/* Endpoints sit on node borders. Keep them above the hover controls and connection handles. */}
          <svg
            className="nodrag nopan"
            width={1}
            height={1}
            style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}
          >
            <EndHandle at={layout.from} end="source" connectorId={id} onDrag={setDrag} />
            <EndHandle at={layout.to} end="target" connectorId={id} onDrag={setDrag} />
          </svg>
        </EdgeLabelRenderer>
      )}
      {editing && <LabelEditor c={c} layout={layout} />}
      <EdgeToolbar
        edgeId={id}
        x={mid.x}
        y={below ? toolbarBottom + 10 : toolbarTop - 10}
        alignY={below ? "top" : "bottom"}
        isVisible={selected === true && drag === null && !editing}
      >
        <ConnectorToolbarContent c={c} />
      </EdgeToolbar>
    </g>
  );
});
