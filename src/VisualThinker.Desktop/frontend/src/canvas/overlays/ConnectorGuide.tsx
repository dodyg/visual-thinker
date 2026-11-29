import { useEffect, useState } from "react";
import { Panel, ViewportPortal, useReactFlow, useViewportStore } from "@xyflow/react";
import { useT } from "@/features/i18n/i18n";
import { useUiStore } from "@/store/uiStore";

const COLOR = "#2563EB";

/**
 * Connector tool cues: a hint banner saying what to click next, and, once a start is picked, a dashed line that
 * follows the pointer from that shape. The crosshair cursor and the hover/source outlines are in style.css.
 */
export function ConnectorGuide() {
  const t = useT();
  const active = useUiStore((s) => s.tool === "connector");
  const from = useUiStore((s) => s.connectorFrom);
  const { screenToFlowPosition, getInternalNode } = useReactFlow();
  const zoom = useViewportStore((s) => s.transform[2]);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!active || !from) return;
    const move = (e: PointerEvent) => setPointer(screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    window.addEventListener("pointermove", move);
    return () => {
      window.removeEventListener("pointermove", move);
      setPointer(null);
    };
  }, [active, from, screenToFlowPosition]);

  if (!active) return null;
  const node = from ? getInternalNode(from) : undefined;
  const start =
    node && node.measured.width !== undefined && node.measured.height !== undefined
      ? {
          x: node.internals.positionAbsolute.x + node.measured.width / 2,
          y: node.internals.positionAbsolute.y + node.measured.height / 2,
        }
      : null;
  return (
    <>
      <Panel position="top-center">
        <div
          role="status"
          data-testid="connector-hint"
          className="pointer-events-none rounded-full border bg-popover px-4 py-1.5 text-sm text-popover-foreground shadow-md"
        >
          {t(from ? "connector.hintEnd" : "connector.hintStart")}
        </div>
      </Panel>
      {start && pointer && (
        <ViewportPortal>
          <svg
            style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}
            width={1}
            height={1}
            data-testid="connector-rubber-band"
          >
            <line
              x1={start.x}
              y1={start.y}
              x2={pointer.x}
              y2={pointer.y}
              stroke={COLOR}
              strokeWidth={2 / zoom}
              strokeDasharray={`${6 / zoom} ${4 / zoom}`}
            />
            <circle cx={pointer.x} cy={pointer.y} r={4 / zoom} fill={COLOR} />
          </svg>
        </ViewportPortal>
      )}
    </>
  );
}
