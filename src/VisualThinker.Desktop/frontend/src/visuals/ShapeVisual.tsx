import { SymbolArt } from "@/features/library/SymbolArt";
import { TEXT_PADDING_X } from "@/geometry/autogrow";
import { itemGeometry } from "@/geometry/shapes";
import { layoutText, type Measurer } from "@/geometry/text";
import type { ShapeItem } from "@/model/types";
import { resolveColor, resolveTextColor } from "@/features/color/resolve";
import type { Theme } from "@/features/color/palette";
import { HUE_TABLE } from "@/features/color/palette";
import { PATTERN_OPACITY, PatternDef } from "@/features/mindmap/patterns";
import { SHADOW_FILTER_ID } from "./defs";
import { TextBlock } from "./TextBlock";

export interface ShapeVisualProps {
  item: ShapeItem;
  theme: Theme;
  measurer: Measurer;
  /** Hides the label while the HTML editor overlay is open. */
  hideText?: boolean;
  /** Id of the shadow filter to reference; export gives every shadowed item its own (see toSvg). */
  shadowId?: string;
}

export function dashArray(style: ShapeItem["style"]["strokeStyle"], width: number): string | undefined {
  if (style === "dashed") return `${6 * (width / 2)} ${4 * (width / 2)}`;
  if (style === "dotted") return `0 ${2 * width}`;
  return undefined;
}

/**
 * The one drawing of a shape, used on screen and in export (principle P-2). Pure: colours are resolved here from
 * palette references for the given theme; no CSS variables.
 */
export function ShapeVisual({
  item,
  theme,
  measurer,
  hideText,
  shadowId = SHADOW_FILTER_ID,
}: ShapeVisualProps) {
  const { style, w } = item;
  const geom = itemGeometry(item);
  const fill = resolveColor(style.fill, theme, "fill");
  const stroke = resolveColor(style.stroke, theme, "stroke");
  const sw = style.strokeWidth;

  const box = geom.textBox;
  const textWidth = Math.max(1, box.w - TEXT_PADDING_X);
  const layout = layoutText(item.label, style.text, textWidth, measurer);
  const textTop = box.y + Math.max(0, (box.h - layout.height) / 2);
  const clipId = `vt-clip-${item.id}`;
  // A pattern is drawn over the fill in the colour the label uses, so it always contrasts; shapes without a fill have none.
  const patternColor = style.pattern && fill ? resolveTextColor(style.fill, undefined, theme) : null;
  const patternId = `vt-pat-${style.pattern}-${(patternColor ?? "").replace("#", "")}`;
  const linkColor = theme === "dark" ? HUE_TABLE.sky.base : HUE_TABLE.sky.strong;

  return (
    <g opacity={style.opacity}>
      {geom.d !== "" && (
        <path
          d={geom.d}
          fill={fill ?? "none"}
          stroke={stroke ?? "none"}
          strokeWidth={stroke ? sw : 0}
          strokeDasharray={stroke ? dashArray(style.strokeStyle, sw) : undefined}
          strokeLinecap={style.strokeStyle === "dotted" ? "round" : undefined}
          strokeLinejoin="round"
          filter={style.shadow === "soft" ? `url(#${shadowId})` : undefined}
        />
      )}
      {geom.d !== "" && style.pattern && patternColor && (
        <>
          <defs>
            <PatternDef id={patternId} kind={style.pattern} color={patternColor} />
          </defs>
          <path d={geom.d} fill={`url(#${patternId})`} opacity={PATTERN_OPACITY} pointerEvents="none" />
        </>
      )}
      {item.symbol && (
        <SymbolArt
          id={item.symbol}
          x={(w - box.y * 0.9) / 2}
          y={box.y * 0.1}
          size={box.y * 0.9}
          color={resolveTextColor(style.fill, style.text.color, theme)}
        />
      )}
      {!hideText && layout.lines.length > 0 && (
        <>
          <clipPath id={clipId}>
            <rect x={box.x} y={box.y} width={box.w} height={box.h} />
          </clipPath>
          <g clipPath={`url(#${clipId})`}>
            <TextBlock
              layout={layout}
              x={box.x + TEXT_PADDING_X / 2}
              y={textTop}
              color={resolveTextColor(style.fill, style.text.color, theme)}
              linkColor={linkColor}
            />
          </g>
        </>
      )}
    </g>
  );
}
