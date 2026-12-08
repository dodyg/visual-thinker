import { Handle, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { memo, useEffect, useRef, useState } from "react";
import { mapBounds, mapLayout } from "@/features/mindmap/geometry";
import { hiddenCount, isInBranch } from "@/features/mindmap/model";
import type { MindMapItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import type { FlowItemNode } from "@/store/flowAdapter";
import { editTopic, moveTopic, moveTopicBeside, selectTopic } from "@/store/actions/mindmap";
import { parseTopicKey, topicKey, useUiStore } from "@/store/uiStore";
import { openLinkAt } from "@/features/richtext/openLink";
import { badgeSideFor, TopicVisual } from "@/visuals/TopicVisual";
import { getMeasurer } from "../measurer";
import { TopicEditor } from "../overlays/TopicEditor";

const DRAG_THRESHOLD = 4;

/** The topic under the pointer other than `selfKey`, found through the DOM (the dragged node follows the pointer). */
function topicUnder(x: number, y: number, selfKey: string): { key: string; rect: DOMRect } | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const node = el.closest("[data-topic-key]");
    const key = node?.getAttribute("data-topic-key");
    if (node && key && key !== selfKey) return { key, rect: node.getBoundingClientRect() };
  }
  return null;
}

/** Outer share of a topic (along the siblings' axis) where a drop becomes a sibling instead of a child. */
const EDGE_BAND = 0.3;

export const TopicNode = memo(function TopicNode({ data, width, height, selected }: NodeProps<FlowItemNode>) {
  const mapId = data.itemId;
  const topicId = data.topicId!;
  const key = topicKey(mapId, topicId);
  const map = useBoardStore((s) => s.doc.items[mapId]) as MindMapItem | undefined;
  const theme = useUiStore((s) => s.theme);
  useUiStore((s) => s.themeRevision); // redraw when a theme changes the canvas neutrals
  const editing = useUiStore((s) => s.editing === key);
  const dropPlace = useUiStore((s) =>
    s.topicDrop?.overId === topicId && s.topicDrop.mapId === mapId ? s.topicDrop.place : null,
  );
  const dropTarget = dropPlace === "child";
  const mapSelected = useUiStore((s) => s.selection.has(mapId));
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const { getViewport } = useReactFlow();
  const endDrag = useRef<(() => void) | null>(null);
  // An unmount mid-drag (board replaced, topic deleted) must not leave window listeners or the drop highlight behind.
  useEffect(() => () => endDrag.current?.(), []);
  if (!map || map.type !== "mindmap" || !map.topics[topicId]) return null;

  const isRoot = topicId === map.rootId;
  const w = width ?? 0;
  const h = height ?? 0;
  const measurer = getMeasurer();
  const rect = mapLayout(map, measurer).get(topicId);
  const hidden = hiddenCount(map, topicId);

  // Non-root topics re-parent by drag: the node follows the pointer, the topic under it is highlighted, and releasing
  // over a valid topic moves the branch there; anywhere else it snaps back (no free positioning).
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || editing) return;
    selectTopic(mapId, topicId);
    if (isRoot || map.locked) return;
    const zoom = getViewport().zoom || 1;
    start.current = { x: e.clientX, y: e.clientY, moved: false };
    const move = (ev: PointerEvent) => {
      const s = start.current;
      if (!s) return;
      const dx = ev.clientX - s.x;
      const dy = ev.clientY - s.y;
      if (!s.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      s.moved = true;
      setOffset({ x: dx / zoom, y: dy / zoom }); // the node lives in the zoomed viewport
      const over = topicUnder(ev.clientX, ev.clientY, key);
      const parsed = over ? parseTopicKey(over.key) : null;
      const target = parsed && parsed.mapId === mapId ? parsed.topicId : null;
      const cur = useBoardStore.getState().doc.items[mapId];
      const ok = target !== null && cur?.type === "mindmap" && !isInBranch(cur, topicId, target);
      // Near a non-root topic's edge the drop is beside it (reorders siblings); in its middle it nests under it.
      let place: "child" | "before" | "after" = "child";
      if (ok && over && target !== cur.rootId) {
        const vertical = cur.layout === "down"; // siblings spread left-to-right instead of top-to-bottom
        const frac = vertical
          ? (ev.clientX - over.rect.left) / over.rect.width
          : (ev.clientY - over.rect.top) / over.rect.height;
        if (frac < EDGE_BAND) place = "before";
        else if (frac > 1 - EDGE_BAND) place = "after";
      }
      useUiStore.getState().setTopicDrop({ mapId, dragId: topicId, overId: ok ? target : null, place });
    };
    const finish = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey);
      endDrag.current = null;
      const moved = start.current?.moved;
      start.current = null;
      setOffset(null);
      // After a drag the panel stays away until the selection changes (as after typing in an editor).
      useUiStore.setState(moved ? { topicDrop: null, toolbarHidden: true } : { topicDrop: null });
    };
    const up = () => {
      const drop = useUiStore.getState().topicDrop;
      const moved = start.current?.moved;
      finish();
      if (moved && drop?.overId) {
        if (drop.place === "child") moveTopic(mapId, topicId, drop.overId);
        else moveTopicBeside(mapId, topicId, drop.overId, drop.place);
      }
    };
    const cancel = () => finish();
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") finish();
    };
    endDrag.current = finish;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey);
  };

  // The selected map shows its bounding box as a group outline, drawn from the root node (the map is centred on it).
  const box = mapSelected && isRoot && rect ? mapBounds({ ...map, x: 0, y: 0 }, measurer) : null;

  return (
    <div
      data-testid={`topic-${topicId}`}
      data-topic-key={key}
      onPointerDown={onPointerDown}
      onClick={(e) => {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey) openLinkAt(e.target);
      }}
      onDoubleClick={() => editTopic(mapId, topicId)}
      style={{
        width: w,
        height: h,
        position: "relative",
        transform: offset ? `translate(${offset.x}px, ${offset.y}px)` : undefined,
        opacity: offset ? 0.8 : 1,
        zIndex: offset ? 10 : undefined,
        cursor: isRoot ? "grab" : "pointer",
      }}
    >
      {box && rect && (
        <div
          aria-hidden="true"
          data-testid="map-outline"
          style={{
            position: "absolute",
            left: box.x - rect.x - 8,
            top: box.y - rect.y - 8,
            width: box.w + 16,
            height: box.h + 16,
            border: "1.5px dashed #2563eb",
            borderRadius: 12,
            pointerEvents: "none",
          }}
        />
      )}
      <svg width={w} height={h} overflow="visible" style={{ display: "block" }}>
        <TopicVisual
          map={map}
          topicId={topicId}
          w={w}
          h={h}
          theme={theme}
          measurer={measurer}
          hideText={editing}
          hidden={hidden}
          badgeSide={rect ? badgeSideFor(map, rect) : "right"}
        />
        {dropPlace && dropPlace !== "child" && (
          <line
            {...(map.layout === "down"
              ? { x1: dropPlace === "before" ? -6 : w + 6, x2: dropPlace === "before" ? -6 : w + 6, y1: -3, y2: h + 3 }
              : { y1: dropPlace === "before" ? -6 : h + 6, y2: dropPlace === "before" ? -6 : h + 6, x1: -3, x2: w + 3 })}
            stroke="#16a34a"
            strokeWidth={3}
            strokeLinecap="round"
            data-testid="topic-drop-line"
            data-place={dropPlace}
          />
        )}
        {(selected || dropTarget) && (
          <rect
            x={-3}
            y={-3}
            width={w + 6}
            height={h + 6}
            rx={12}
            fill="none"
            stroke={dropTarget ? "#16a34a" : "#2563eb"}
            strokeWidth={dropTarget ? 3 : 2}
            data-testid={dropTarget ? "topic-drop-target" : "topic-selected"}
          />
        )}
      </svg>
      {editing && <TopicEditor map={map} topicId={topicId} w={w} h={h} />}
      <Handle type="target" position={Position.Left} isConnectable={false} style={{ opacity: 0 }} />
      <Handle type="source" position={Position.Right} isConnectable={false} style={{ opacity: 0 }} />
    </div>
  );
});
