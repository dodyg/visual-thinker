import type { NodeChangeset } from "@xyflow/react";
import { useCallback } from "react";
import type { Rect } from "@/geometry/shapes";
import { snap, unionRect } from "@/geometry/snapping";
import type { Item } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import type { FlowItemNode } from "@/store/flowAdapter";
import { expandSelection } from "@/store/actions/groups";
import { parseTopicKey, useUiStore } from "@/store/uiStore";
import { absoluteRect, mapLayout } from "@/features/mindmap/geometry";
import { getMeasurer } from "./measurer";
import { selectTopic } from "@/store/actions/mindmap";
import { releaseBackwardPins } from "@/store/actions/connectors";
import { isAltHeld, useModifierTracking } from "./modifiers";

/** Moves in the document are quantized to avoid sub-pixel drift in saved files. */
const round = (n: number) => Math.round(n * 100) / 100;

/** Bounds of an item at a given position; null for items without simple bounds (connectors, mind maps for now). */
function rectOf(
  item: Item,
  x = item.type === "connector" ? 0 : item.x,
  y = item.type === "connector" ? 0 : item.y,
): Rect | null {
  return item.type === "connector" || item.type === "mindmap" ? null : { x, y, w: item.w, h: item.h };
}

/**
 * Adjusts drag position changes so the dragged items snap to guides, equal spacing or the grid. All dragged items
 * move by the same amount, so a multi-selection keeps its shape. Returns the guides to display.
 */
export function snapMoves(
  moves: { id: string; x: number; y: number }[],
  items: Record<string, Item>,
  zoom: number,
  disabled: boolean,
): { moves: { id: string; x: number; y: number }[]; guides: ReturnType<typeof snap> | null } {
  const rects: Rect[] = [];
  for (const m of moves) {
    const item = items[m.id];
    const r = item ? rectOf(item, m.x, m.y) : null;
    if (r) rects.push(r);
  }
  if (rects.length === 0) return { moves, guides: null };
  const movingIds = new Set(moves.map((m) => m.id));
  const others: Rect[] = [];
  for (const [id, item] of Object.entries(items)) {
    if (movingIds.has(id)) continue;
    const r = rectOf(item);
    if (r) others.push(r);
  }
  const result = snap(unionRect(rects), others, zoom, { disabled });
  return {
    moves: moves.map((m) => ({ id: m.id, x: round(m.x + result.dx), y: round(m.y + result.dy) })),
    guides: result,
  };
}

/**
 * Translates React Flow node changes into store actions (see the NodeChangeset class in @xyflow/system).
 * Drag gestures are bracketed by begin/endGesture so a whole drag is one undo step.
 * `remove` changes are ignored: Delete is handled by our own shortcuts.
 */
export function useFlowChanges() {
  useModifierTracking();

  const onNodesChange = useCallback((changes: NodeChangeset<FlowItemNode>) => {
    let moves: { id: string; x: number; y: number }[] = [];
    let dragged = false;
    const sizes: { id: string; w: number; h: number }[] = [];
    let selection: Set<string> | null = null;
    // Mind map topics are nodes "mapId:topicId": a selected topic selects its map; a root drag moves the map.
    let pickedTopic: { mapId: string; topicId: string } | null = null;
    const unpickedMaps = new Set<string>();

    for (const change of changes.toArray()) {
      const topic = parseTopicKey(change.id);
      if (topic) {
        const map = useBoardStore.getState().doc.items[topic.mapId];
        if (change.type === "position" && change.position && map?.type === "mindmap") {
          if (topic.topicId === map.rootId && change.dragging !== undefined) {
            const r = mapLayout(map, getMeasurer()).get(map.rootId);
            if (r) {
              // The root node sits at its layout rectangle; the map position is its centre.
              const abs = absoluteRect({ ...map, x: 0, y: 0 }, r);
              moves.push({
                id: map.id,
                x: round(change.position.x - abs.x),
                y: round(change.position.y - abs.y),
              });
            }
          }
        } else if (change.type === "select") {
          if (change.selected) pickedTopic = topic;
          else unpickedMaps.add(topic.mapId);
        }
        continue;
      }
      if (change.type === "position" && change.position) {
        moves.push({ id: change.id, x: round(change.position.x), y: round(change.position.y) });
        if (change.dragging !== undefined) dragged = true; // resizes also move the origin; only drags snap
      } else if (change.type === "dimensions" && change.resizing && change.dimensions) {
        sizes.push({ id: change.id, w: round(change.dimensions.width), h: round(change.dimensions.height) });
      } else if (change.type === "select") {
        selection ??= new Set(useUiStore.getState().selection);
        if (change.selected) selection.add(change.id);
        else selection.delete(change.id);
      }
    }

    const board = useBoardStore.getState();
    if (dragged && moves.length > 0) {
      const zoom = board.doc.canvas.viewport.zoom;
      const snapped = snapMoves(moves, board.doc.items, zoom, isAltHeld());
      moves = snapped.moves;
      useUiStore.setState({
        guides: snapped.guides?.guides ?? [],
        gapMarkers: snapped.guides?.markers ?? [],
      });
    }

    if (moves.length > 0 || sizes.length > 0) {
      board.apply("Move or resize", (d) => {
        for (const m of moves) {
          const item = d.items[m.id];
          if (item && item.type !== "connector") {
            item.x = m.x;
            item.y = m.y;
          }
        }
        for (const s of sizes) {
          const item = d.items[s.id];
          if (item && item.type !== "connector" && item.type !== "mindmap") {
            item.w = s.w;
            item.h = s.h;
          }
        }
      });
    }
    if (pickedTopic) selectTopic(pickedTopic.mapId, pickedTopic.topicId);
    else if (unpickedMaps.size > 0) {
      selection ??= new Set(useUiStore.getState().selection);
      for (const id of unpickedMaps) selection.delete(id);
    }
    if (selection)
      useUiStore
        .getState()
        .setSelection(
          expandSelection(useBoardStore.getState().doc, selection, useUiStore.getState().enteredGroup),
        );
  }, []);

  const onDragStart = useCallback(() => useBoardStore.getState().beginGesture(), []);
  const onDragStop = useCallback(() => {
    releaseBackwardPins(useUiStore.getState().selection);
    useBoardStore.getState().endGesture("Move");
    useUiStore.setState({ guides: [], gapMarkers: [], toolbarHidden: true });
  }, []);

  return { onNodesChange, onDragStart, onDragStop };
}
