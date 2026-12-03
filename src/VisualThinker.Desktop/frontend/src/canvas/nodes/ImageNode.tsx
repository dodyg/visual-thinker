import { Handle, NodeResizer, Position, type NodeProps } from "@xyflow/react";
import { memo, useEffect, useState } from "react";
import { assetUrl } from "@/features/files/assets";
import type { ImageItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import type { FlowItemNode } from "@/store/flowAdapter";
import { addConnector } from "@/store/actions/connectors";
import { useUiStore } from "@/store/uiStore";
import { ImageVisual } from "@/visuals/ImageVisual";

const SIDES = [
  [Position.Top, "top"],
  [Position.Right, "right"],
  [Position.Bottom, "bottom"],
  [Position.Left, "left"],
] as const;

const MIN_IMAGE = 24;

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

export const ImageNode = memo(function ImageNode({ id, selected }: NodeProps<FlowItemNode>) {
  const item = useBoardStore((s) => s.doc.items[id]) as ImageItem | undefined;
  const connectorTool = useUiStore((s) => s.tool === "connector");
  const [hover, setHover] = useState(false);
  const shift = useShiftHeld();
  if (!item || item.type !== "image") return null;
  const handlesVisible = hover || connectorTool;

  return (
    <div
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onClick={() => onToolClick(item.id)}
      style={{ width: item.w, height: item.h, position: "relative" }}
      data-testid={`image-${item.id}`}
    >
      {/* Images keep their proportions when resized; Shift frees them (the reverse of shapes). */}
      <NodeResizer
        isVisible={selected && !item.locked}
        keepAspectRatio={!shift}
        minWidth={MIN_IMAGE}
        minHeight={MIN_IMAGE}
        onResizeStart={() => useBoardStore.getState().beginGesture()}
        onResizeEnd={() => useBoardStore.getState().endGesture("Resize")}
      />
      <svg width={item.w} height={item.h} overflow="visible" style={{ display: "block" }}>
        <ImageVisual item={item} href={assetUrl(item.assetId)} />
      </svg>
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
