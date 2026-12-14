import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";

/**
 * Whether a floating toolbar may show: not during a drag/resize gesture, and not right after a move (it would pop up
 * over the connectors still settling). After a move it returns when the selection is clicked or changed.
 */
export function useGestureSettled(): boolean {
  const dragging = useBoardStore((s) => s.gestureBase !== null);
  const hidden = useUiStore((s) => s.toolbarHidden || s.slidesPanelOpen || s.topicDrop !== null);
  return !dragging && !hidden;
}
