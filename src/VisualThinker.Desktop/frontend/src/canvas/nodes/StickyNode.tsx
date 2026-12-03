import { Handle, NodeResizer, Position, type NodeProps } from "@xyflow/react";
import { memo, useState } from "react";
import type { StickyItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import type { FlowItemNode } from "@/store/flowAdapter";
import { addConnector } from "@/store/actions/connectors";
import { topGroupOf } from "@/store/actions/groups";
import { useUiStore } from "@/store/uiStore";
import { openLinkAt } from "@/features/richtext/openLink";
import { StickyVisual } from "@/visuals/StickyVisual";
import { getMeasurer } from "../measurer";
import { StickyEditor } from "../overlays/StickyEditor";

const SIDES = [
  [Position.Top, "top"],
  [Position.Right, "right"],
  [Position.Bottom, "bottom"],
  [Position.Left, "left"],
] as const;

const MIN_NOTE = 64;

/** Connector tool: the first click picks the start, the second the end (same as shapes). */
function onToolClick(id: string) {
  const ui = useUiStore.getState();
  if (ui.tool !== "connector") return;
  if (!ui.connectorFrom) {
    useUiStore.setState({ connectorFrom: id });
    return;
  }
  const made = addConnector({ itemId: ui.connectorFrom }, { itemId: id });
  useUiStore.setState({ connectorFrom: null });
  // React Flow selects the clicked node right after this handler. Stay in connector mode (which shows no format panel)
  // until that has happened, then leave it and select the connector, so the panel never opens on the second target.
  setTimeout(() => {
    useUiStore.setState({ tool: "select" });
    if (made) ui.setSelection([made]);
  }, 0);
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

export const StickyNode = memo(function StickyNode({ id, selected }: NodeProps<FlowItemNode>) {
  const item = useBoardStore((s) => s.doc.items[id]) as StickyItem | undefined;
  const editing = useUiStore((s) => s.editing === id);
  const connectorTool = useUiStore((s) => s.tool === "connector");
  const [hover, setHover] = useState(false);
  if (!item || item.type !== "sticky") return null;
  const handlesVisible = hover || connectorTool;

  return (
    <div
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onClick={(e) => {
        if ((e.ctrlKey || e.metaKey) && openLinkAt(e.target)) return;
        onToolClick(item.id);
      }}
      onDoubleClick={() => onDoubleClick(item.id)}
      style={{ width: item.w, height: item.h, position: "relative" }}
      data-testid={`sticky-${item.id}`}
      data-color={item.color}
    >
      <NodeResizer
        isVisible={selected && !item.locked}
        minWidth={MIN_NOTE}
        minHeight={MIN_NOTE}
        onResizeStart={() => useBoardStore.getState().beginGesture()}
        onResizeEnd={() => useBoardStore.getState().endGesture("Resize")}
      />
      <svg width={item.w} height={item.h} overflow="visible" style={{ display: "block" }}>
        <StickyVisual item={item} measurer={getMeasurer()} hideText={editing} />
      </svg>
      {editing && <StickyEditor item={item} />}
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
