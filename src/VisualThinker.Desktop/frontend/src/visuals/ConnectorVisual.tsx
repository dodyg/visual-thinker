import { NEUTRALS, type Theme } from "@/features/color/palette";
import { resolveColor } from "@/features/color/resolve";
import type { ConnectorLayout } from "@/geometry/connectorLayout";
import type { ConnectorItem } from "@/model/types";
import { dashArray } from "./ShapeVisual";

export interface ConnectorVisualProps {
  connector: Pick<ConnectorItem, "stroke" | "strokeWidth" | "strokeStyle">;
  layout: ConnectorLayout;
  theme: Theme;
}

/** The one drawing of a connector, used on screen and in export (principle P-2): the line plus its end markers. */
export function ConnectorVisual({ connector, layout, theme }: ConnectorVisualProps) {
  const color = resolveColor(connector.stroke, theme, "stroke") ?? NEUTRALS[theme].text;
  const w = connector.strokeWidth;
  const dotted = connector.strokeStyle === "dotted";
  return (
    <g>
      <path
        d={layout.line.d}
        fill="none"
        stroke={color}
        strokeWidth={w}
        strokeDasharray={dashArray(connector.strokeStyle, w)}
        strokeLinecap={dotted ? "round" : undefined}
        strokeLinejoin="round"
      />
      {[layout.startMarker, layout.endMarker].map((m, i) =>
        m ? (
          <path
            key={i}
            d={m.d}
            fill={m.filled ? color : "none"}
            stroke={color}
            strokeWidth={w}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null,
      )}
    </g>
  );
}
