import { ViewportPortal, useViewportStore } from "@xyflow/react";
import { useUiStore } from "@/store/uiStore";

export const GUIDE_COLOR = "#EC4899";

/**
 * Pink alignment guides and equal-spacing markers, drawn in flow coordinates inside the viewport so they pan and zoom
 * with the board. Stroke width is divided by zoom to stay 1 screen px.
 */
export function AlignmentGuides() {
  const insertion = useUiStore((s) => s.insertion);
  const guides = useUiStore((s) => s.guides);
  const markers = useUiStore((s) => s.gapMarkers);
  const zoom = useViewportStore((s) => s.transform[2]);
  if (!insertion && guides.length === 0 && markers.length === 0) return null;
  const sw = 1 / zoom;
  return (
    <ViewportPortal>
      <svg
        style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}
        width={1}
        height={1}
        data-testid="guides"
      >
        {insertion && (
          <g data-testid="insert-preview">
            <path
              d={insertion.path}
              stroke="var(--primary)"
              strokeWidth={6 * sw}
              strokeLinecap="round"
              opacity={0.7}
              fill="none"
            />
            {insertion.positions.map((p) => (
              <rect
                key={p.id}
                x={p.x}
                y={p.y}
                width={p.w}
                height={p.h}
                rx={6 * sw}
                stroke="var(--primary)"
                strokeWidth={2 * sw}
                strokeDasharray={`${5 * sw} ${3 * sw}`}
                fill="var(--primary)"
                fillOpacity={0.1}
              />
            ))}
          </g>
        )}
        {guides.map((g, i) =>
          g.axis === "x" ? (
            <line
              key={`g${i}`}
              x1={g.position}
              x2={g.position}
              y1={g.from}
              y2={g.to}
              stroke={GUIDE_COLOR}
              strokeWidth={sw}
            />
          ) : (
            <line
              key={`g${i}`}
              x1={g.from}
              x2={g.to}
              y1={g.position}
              y2={g.position}
              stroke={GUIDE_COLOR}
              strokeWidth={sw}
            />
          ),
        )}
        {markers.map((m, i) => (
          <g key={`m${i}`} stroke={GUIDE_COLOR} strokeWidth={sw}>
            <line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} />
            {m.y1 === m.y2 ? (
              <>
                <line x1={m.x1} x2={m.x1} y1={m.y1 - 4 * sw} y2={m.y1 + 4 * sw} />
                <line x1={m.x2} x2={m.x2} y1={m.y2 - 4 * sw} y2={m.y2 + 4 * sw} />
              </>
            ) : (
              <>
                <line y1={m.y1} y2={m.y1} x1={m.x1 - 4 * sw} x2={m.x1 + 4 * sw} />
                <line y1={m.y2} y2={m.y2} x1={m.x2 - 4 * sw} x2={m.x2 + 4 * sw} />
              </>
            )}
            <text
              data-testid="gap-distance"
              x={(m.x1 + m.x2) / 2 + (m.x1 === m.x2 ? 8 * sw : 0)}
              y={(m.y1 + m.y2) / 2 - (m.y1 === m.y2 ? 10 * sw : 0)}
              textAnchor={m.x1 === m.x2 ? "start" : "middle"}
              dominantBaseline="central"
              fontSize={12 * sw}
              fontWeight={600}
              fill={GUIDE_COLOR}
              stroke="var(--background)"
              strokeWidth={3 * sw}
              paintOrder="stroke"
            >
              {Math.round(Math.hypot(m.x2 - m.x1, m.y2 - m.y1))} px
            </text>
          </g>
        ))}
      </svg>
    </ViewportPortal>
  );
}
