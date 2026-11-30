import { HUE_TABLE, STICKY_TABLE, STICKY_TEXT } from "@/features/color/palette";
import { fitText, STICKY_PADDING, stickyTextBox } from "@/features/sticky/fitText";
import type { Measurer } from "@/geometry/text";
import type { StickyItem } from "@/model/types";
import { SHADOW_FILTER_ID } from "./defs";
import { TextBlock } from "./TextBlock";

export interface StickyVisualProps {
  item: StickyItem;
  measurer: Measurer;
  /** Hides the label while the HTML editor overlay is open. */
  hideText?: boolean;
  /** Id of the shadow filter to reference; export gives every shadowed item its own (see toSvg). */
  shadowId?: string;
}

/**
 * The one drawing of a sticky note, used on screen and in export (principle P-2): a square in the note colour with a
 * soft shadow, a faint paper sheen (a gradient, not noise: cheap and identical in every renderer) and text in #2B2B2B
 * that shrinks to fit.
 */
export function StickyVisual({ item, measurer, hideText, shadowId = SHADOW_FILTER_ID }: StickyVisualProps) {
  const { w, h } = item;
  const fill = STICKY_TABLE[item.color];
  const sheenId = `vt-sheen-${item.id}`;
  const fitted = fitText(item.label, stickyTextBox(w, h), measurer, item.font);
  return (
    <g>
      <defs>
        <linearGradient id={sheenId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.4" />
          <stop offset="0.55" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.06" />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill={fill} filter={`url(#${shadowId})`} />
      <rect width={w} height={h} fill={`url(#${sheenId})`} />
      {!hideText && fitted.layout.lines.length > 0 && (
        <TextBlock layout={fitted.layout} x={STICKY_PADDING} y={STICKY_PADDING} color={STICKY_TEXT} linkColor={HUE_TABLE.sky.strong} />
      )}
    </g>
  );
}
