import type { NodeChangeset } from "@xyflow/react";
import { useCallback } from "react";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import type { FlowItemNode } from "@/store/flowAdapter";

/** Moves in the document are quantized to avoid sub-pixel drift in saved files. */
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Translates React Flow node changes into store actions (see the NodeChangeset class in @xyflow/system).
 * Drag gestures are bracketed by begin/endGesture so a whole drag is one undo step.
 * `remove` changes are ignored: Delete is handled by our own shortcuts.
 */
export function useFlowChanges() {
  const onNodesChange = useCallback((changes: NodeChangeset<FlowItemNode>) => {
    const moves: { id: string; x: number; y: number }[] = [];
    const sizes: { id: string; w: number; h: number; x?: number; y?: number }[] = [];
    let selection: Set<string> | null = null;

    for (const change of changes.toArray()) {
      if (change.type === "position" && change.position) {
        moves.push({ id: change.id, x: round(change.position.x), y: round(change.position.y) });
      } else if (change.type === "dimensions" && change.resizing && change.dimensions) {
        sizes.push({ id: change.id, w: round(change.dimensions.width), h: round(change.dimensions.height) });
      } else if (change.type === "select") {
        selection ??= new Set(useUiStore.getState().selection);
        if (change.selected) selection.add(change.id);
        else selection.delete(change.id);
      }
    }

    if (moves.length > 0 || sizes.length > 0) {
      useBoardStore.getState().apply("Move or resize", (d) => {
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
    if (selection) useUiStore.getState().setSelection(selection);
  }, []);

  const onDragStart = useCallback(() => useBoardStore.getState().beginGesture(), []);
  const onDragStop = useCallback(() => useBoardStore.getState().endGesture("Move"), []);

  return { onNodesChange, onDragStart, onDragStop };
}
