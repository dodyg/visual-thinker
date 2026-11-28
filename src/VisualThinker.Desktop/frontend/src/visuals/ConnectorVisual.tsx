import { NEUTRALS, type Theme } from "@/features/color/palette";
import { resolveColor } from "@/features/color/resolve";
import type { ConnectorLayout } from "@/geometry/connectorLayout";
import type { ConnectorItem } from "@/model/types";
import { resolveTextColor } from "@/features/color/resolve";
import { labelBox } from "@/geometry/connectorLabel";
import type { Measurer } from "@/geometry/text";
import { dashArray } from "./ShapeVisual";
import { TextBlock } from "./TextBlock";

export interface ConnectorVisualProps {
  connector: Pick<ConnectorItem, "stroke" | "strokeWidth" | "strokeStyle" | "label">;
  layout: ConnectorLayout;
  theme: Theme;
  /** Needed to draw the label; without it the label is left out. */
  measurer?: Measurer;
  /**
   * Colour of the box behind the label, so it reads over the line. Defaults to the theme's canvas colour; null draws
   * no box (transparent exports).
   */
  labelBackground?: string | null;
  /** Hides the label while its HTML editor is open. */
  hideLabel?: boolean;
}

/** The one drawing of a connector, used on screen and in export (principle P-2): the line plus its end markers. */
export function ConnectorVisual({
  connector,
  layout,
  theme,
  measurer,
  labelBackground,
  hideLabel,
}: ConnectorVisualProps) {
  const color = resolveColor(connector.stroke, theme, "stroke") ?? NEUTRALS[theme].text;
  const w = connector.strokeWidth;
  const dotted = connector.strokeStyle === "dotted";
  const box =
    measurer && connector.label && !hideLabel
      ? labelBox(connector.label.text, layout.full, connector.label.t, measurer)
      : null;
  const background = labelBackground === undefined ? NEUTRALS[theme].canvas : labelBackground;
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
      {box && (
        <g data-testid="connector-label">
          {background && (
            <rect
              x={box.rect.x}
              y={box.rect.y}
              width={box.rect.w}
              height={box.rect.h}
              rx={4}
              fill={background}
            />
          )}
          <TextBlock
            layout={box.layout}
            x={box.textX}
            y={box.textY}
            color={resolveTextColor("none", undefined, theme)}
          />
        </g>
      )}
    </g>
  );
}
