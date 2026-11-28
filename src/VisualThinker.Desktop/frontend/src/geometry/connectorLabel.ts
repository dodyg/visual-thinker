// Placement of a connector's text label: a small box centred on the point at `t` along the route. Pure.
import type { Rect } from "@/geometry/bounds";
import type { ConnectorPath } from "@/geometry/connectors";
import { layoutText, type Measurer, type TextLayout } from "@/geometry/text";
import type { Label, TextStyle } from "@/model/types";

export const LABEL_STYLE: TextStyle = { size: "M", align: "center", font: "inter" };
/** Labels wrap at this width. */
export const LABEL_MAX_WIDTH = 160;
export const LABEL_PAD_X = 6;
export const LABEL_PAD_Y = 3;

export interface LabelBox {
  layout: TextLayout;
  /** The box (also the legibility background), in flow coordinates. */
  rect: Rect;
  /** Top-left of the text layout, in flow coordinates. */
  textX: number;
  textY: number;
}

/** Lays out a label centred on the route at `t`; null when the label is empty. */
export function labelBox(label: Label, path: ConnectorPath, t: number, m: Measurer): LabelBox | null {
  const first = layoutText(label, LABEL_STYLE, LABEL_MAX_WIDTH, m);
  if (first.lines.length === 0) return null;
  // Lay out again at the widest line's width so lines centre inside a tight box.
  const width = Math.min(LABEL_MAX_WIDTH, Math.ceil(first.width) + 1);
  const layout = layoutText(label, LABEL_STYLE, width, m);
  const c = path.labelPoint(t);
  const w = width + 2 * LABEL_PAD_X;
  const h = layout.height + 2 * LABEL_PAD_Y;
  const rect = { x: c.x - w / 2, y: c.y - h / 2, w, h };
  return { layout, rect, textX: rect.x + LABEL_PAD_X, textY: rect.y + LABEL_PAD_Y };
}
