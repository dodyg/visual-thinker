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
import { isSafeUrl } from "@/features/richtext/runs";
import { api } from "@/rpc/api";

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

function withoutColor(text: ShapeItem["style"]["text"]): ShapeItem["style"]["text"] {
  const rest = { ...text };
  delete rest.color;
  return rest;
}

/** Ctrl+click on a link run opens it in the system browser (http and https only). True when a link was hit. */
function openLinkAt(target: EventTarget): boolean {
  const href = target instanceof Element ? target.closest("[data-href]")?.getAttribute("data-href") : null;
  if (!href || !isSafeUrl(href)) return false;
  void api.app.openLink({ url: href }).catch(() => undefined);
  return true;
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
  useUiStore((s) => s.themeRevision); // redraw when a theme changes the canvas neutrals
  const editing = useUiStore((s) => s.editing === id);
  const connectorTool = useUiStore((s) => s.tool === "connector");
  const onlyThisSelected = useUiStore((s) => s.selection.size === 1 && s.selection.has(id));
  const preview = useUiStore((s) => (s.colorPreview?.ids.includes(id) ? s.colorPreview : null));
  const [hover, setHover] = useState(false);
  const shift = useShiftHeld();
  if (!item || item.type !== "shape") return null;
  const shown: ShapeItem =
    preview && item.kind !== "text"
      ? {
          ...item,
          style: {
            ...item.style,
            fill: preview.fill ?? item.style.fill,
            stroke: preview.stroke ?? item.style.stroke,
            text: preview.fill || preview.stroke ? withoutColor(item.style.text) : item.style.text,
          },
        }
      : item;

  const handlesVisible = hover || connectorTool;
  // Resizing never shrinks below the text height when autoGrow is on.
  const minHeight = item.autoGrow ? Math.max(MIN_SIZE, neededHeight(item, getMeasurer())) : MIN_SIZE;
  const gesture = useBoardStore.getState();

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
        <ShapeVisual item={shown} theme={theme} measurer={getMeasurer()} hideText={editing} />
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
