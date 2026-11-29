// Sticky note text fitting (P3-05). Pure: the caller supplies the measurer.
import { layoutText, LINE_HEIGHT, type LaidOutLine, type Measurer, type TextLayout } from "@/geometry/text";
import type { Label, TextStyle } from "@/model/types";

/** Padding inside a note (all sides). */
export const STICKY_PADDING = 16;
export const MAX_FONT_PX = 20;
export const MIN_FONT_PX = 10;

export interface FittedText {
  sizePx: number;
  layout: TextLayout;
  /** True when the text still did not fit at the minimum size and the last visible line ends in an ellipsis. */
  clipped: boolean;
}

/** The text area of a note of the given size. */
export const stickyTextBox = (w: number, h: number) => ({
  w: Math.max(1, w - 2 * STICKY_PADDING),
  h: Math.max(1, h - 2 * STICKY_PADDING),
});

function styleFor(font: "inter" | "hand", align: TextStyle["align"]): TextStyle {
  return { size: "M", align, font };
}

/** Shortens a line until it plus an ellipsis fits `maxWidth`; returns the new line. */
function ellipsize(line: LaidOutLine, maxWidth: number, m: Measurer): LaidOutLine {
  const runs = line.runs.map((r) => ({ ...r }));
  const last = runs.at(-1);
  if (!last) return line;
  let text = last.text.trimEnd();
  const measure = () => runs.reduce((w, r) => w + m.width(r.text, r.font), 0);
  last.text = text + "…";
  while (text.length > 0 && measure() > maxWidth) {
    text = text.slice(0, -1).trimEnd();
    last.text = text + "…";
  }
  return { ...line, runs, width: measure() };
}

/**
 * The largest font size (20 px down to 10 px, in 1 px steps) at which the label fits the box; at the minimum, lines
 * that do not fit are dropped and the last one gets an ellipsis, so text never overflows. Computed at render time, not
 * stored.
 */
export function fitText(
  label: Label,
  box: { w: number; h: number },
  m: Measurer,
  font: "inter" | "hand" = "inter",
  align: TextStyle["align"] = "left",
): FittedText {
  const style = styleFor(font, align);
  let layout = layoutText(label, style, box.w, m, { sizePx: MAX_FONT_PX });
  for (let size = MAX_FONT_PX; size >= MIN_FONT_PX; size--) {
    layout = layoutText(label, style, box.w, m, { sizePx: size });
    if (layout.height <= box.h) return { sizePx: size, layout, clipped: false };
  }
  // Still too tall at the minimum size: keep the lines that fit, ellipsis on the last.
  const lineH = MIN_FONT_PX * LINE_HEIGHT;
  const keep = Math.max(1, Math.floor(box.h / lineH));
  const lines = layout.lines.slice(0, keep);
  lines[lines.length - 1] = ellipsize(lines[lines.length - 1]!, box.w, m);
  return {
    sizePx: MIN_FONT_PX,
    layout: { ...layout, lines, height: lines.length * lineH, width: Math.max(...lines.map((l) => l.width)) },
    clipped: true,
  };
}
