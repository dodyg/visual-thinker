import type { ShapeItem } from "@/model/types";
import { shapePath } from "./shapes";
import { layoutText, type Measurer } from "./text";

/** Total horizontal text padding (6 px each side), spec section 9. */
export const TEXT_PADDING_X = 12;
/** Vertical breathing room around the text (6 px each side). */
export const TEXT_PADDING_Y = 12;
export const MIN_SIZE = 24;

/**
 * The height a shape needs so its label fits: the label height plus the part of the shape that is not text box,
 * plus padding. Shapes never shrink below MIN_SIZE.
 */
export function neededHeight(item: ShapeItem, m: Measurer): number {
  const box = shapePath(item.kind, item.w, item.h, item.style.cornerRadius).textBox;
  const layout = layoutText(item.label, item.style.text, Math.max(1, box.w - TEXT_PADDING_X), m);
  if (layout.lines.length === 0) return MIN_SIZE;
  const chrome = item.h - box.h; // part of the outline that is not text box (wave, caps, diamond tips)
  // For shapes whose text box scales with height (diamond, ellipse...), grow by the same ratio.
  const ratio = box.h / item.h;
  const needed = (layout.height + TEXT_PADDING_Y) / (ratio > 0 ? ratio : 1);
  return Math.max(MIN_SIZE, Math.ceil(Math.max(needed, layout.height + TEXT_PADDING_Y + chrome)));
}

/** Height to use for an item: grows to fit when `autoGrow` is on, otherwise unchanged. */
export function fittedHeight(item: ShapeItem, m: Measurer): number {
  return item.autoGrow ? Math.max(item.h, neededHeight(item, m)) : item.h;
}
