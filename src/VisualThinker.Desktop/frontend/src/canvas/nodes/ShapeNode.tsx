import { Handle, NodeResizer, Position, type NodeProps } from "@xyflow/react";
import { memo, useEffect, useState } from "react";
import { MIN_SIZE, neededHeight } from "@/geometry/autogrow";
import type { ShapeItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import type { FlowItemNode } from "@/store/flowAdapter";
import { topGroupOf } from "@/store/actions/groups";
import { addConnector } from "@/store/actions/connectors";
import { useUiStore } from "@/store/uiStore";
import { QuickAddArrows } from "../overlays/QuickAddArrows";
import { ShapeVisual } from "@/visuals/ShapeVisual";
import { getMeasurer } from "../measurer";
import { TextEditor } from "../overlays/TextEditor";

/** Connector tool: the first click picks the start, the second the end. */
function onToolClick(id: string) {
  const ui = useUiStore.getState();
  if (ui.tool !== "connector") return;
  if (!ui.connectorFrom) {
    useUiStore.setState({ connectorFrom: id });
    return;
  }
  const made = addConnector({ itemId: ui.connectorFrom }, { itemId: id });
  useUiStore.setState({ connectorFrom: null, tool: "select" });
  // React Flow selects the clicked node right after this handler; select the connector once that has happened.
  if (made) setTimeout(() => ui.setSelection([made]), 0);
}

/** Double-click enters a group first (members become individually selectable), then edits text. */
function onDoubleClick(id: string) {
  const ui = useUiStore.getState();
  const top = topGroupOf(useBoardStore.getState().doc, id);
  if (top && ui.enteredGroup !== top) {
    useUiStore.setState({ enteredGroup: top });
    ui.setSelection([id]);
    useUiStore.setState({ enteredGroup: top });
    return;
  }
  ui.startEditing(id);
}

const SIDES = [
  [Position.Top, "top"],
  [Position.Right, "right"],
  [Position.Bottom, "bottom"],
  [Position.Left, "left"],
] as const;

function useShiftHeld(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => setHeld(e.shiftKey);
    window.addEventListener("keydown", on);
    window.addEventListener("keyup", on);
    return () => {
      window.removeEventListener("keydown", on);
      window.removeEventListener("keyup", on);
    };
  }, []);
  return held;
}

export const ShapeNode = memo(function ShapeNode({ id, selected }: NodeProps<FlowItemNode>) {
  const item = useBoardStore((s) => s.doc.items[id]) as ShapeItem | undefined;
  const theme = useUiStore((s) => s.theme);
  const editing = useUiStore((s) => s.editing === id);
  const connectorTool = useUiStore((s) => s.tool === "connector");
  const onlyThisSelected = useUiStore((s) => s.selection.size === 1 && s.selection.has(id));
  const [hover, setHover] = useState(false);
  const shift = useShiftHeld();
  if (!item || item.type !== "shape") return null;

  const handlesVisible = hover || connectorTool;
  // Resizing never shrinks below the text height when autoGrow is on.
  const minHeight = item.autoGrow ? Math.max(MIN_SIZE, neededHeight(item, getMeasurer())) : MIN_SIZE;
  const gesture = useBoardStore.getState();

  return (
    <div
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onClick={() => onToolClick(item.id)}
      onDoubleClick={() => onDoubleClick(item.id)}
      style={{ width: item.w, height: item.h, position: "relative" }}
      data-testid={`shape-${item.id}`}
      data-kind={item.kind}
    >
      <NodeResizer
        isVisible={selected && !item.locked}
        keepAspectRatio={shift}
        minWidth={MIN_SIZE}
        minHeight={minHeight}
        onResizeStart={() => gesture.beginGesture()}
        onResizeEnd={() => useBoardStore.getState().endGesture("Resize")}
      />
      <svg width={item.w} height={item.h} overflow="visible" style={{ display: "block" }}>
        <ShapeVisual item={item} theme={theme} measurer={getMeasurer()} hideText={editing} />
      </svg>
      {editing && <TextEditor item={item} />}
      {selected && onlyThisSelected && hover && !editing && !item.locked && <QuickAddArrows id={item.id} />}
      {SIDES.map(([position, side]) => (
        <Handle
          key={side}
          id={side}
          type="source"
          position={position}
          style={{ opacity: handlesVisible ? 1 : 0, transition: "opacity 120ms" }}
        />
      ))}
    </div>
  );
});
