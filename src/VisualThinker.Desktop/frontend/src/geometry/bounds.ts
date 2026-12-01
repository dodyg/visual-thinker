import { labelBox } from "@/geometry/connectorLabel";
import type { Measurer } from "@/geometry/text";
import { layoutBounds, layoutInDoc } from "@/geometry/connectorLayout";
import { mapBounds } from "@/features/mindmap/geometry";
import type { DocState, Item } from "@/model/types";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Extra room a soft shadow needs around an item (blur 3 px + offset 3 px, rounded up). */
export const SHADOW_MARGIN = 8;

/**
 * The area an item paints, in flow coordinates: its box grown by half the stroke width and, with a soft shadow,
 * by the shadow's reach. Connectors need `doc` (see below); items without a visual yet (P3) use their plain box.
 */
export function itemBounds(item: Item, doc?: Pick<DocState, "items">, measurer?: Measurer): Rect | null {
  if (item.type === "connector") {
    // A connector's area depends on the items it joins, so it can only be measured with the document.
    const layout = doc ? layoutInDoc(doc, item, measurer) : null;
    if (!layout) return null;
    const line = layoutBounds(layout, item.strokeWidth);
    const label =
      measurer && item.label ? labelBox(item.label.text, layout.full, item.label.t, measurer) : null;
    return label ? (unionRects([line, label.rect]) ?? line) : line;
  }
  if (item.type === "mindmap") {
    // A map covers all its visible topics; without a measurer only its root point is known.
    return measurer ? mapBounds(item, measurer) : { x: item.x, y: item.y, w: 0, h: 0 };
  }
  if (item.type === "sticky") {
    return {
      x: item.x - SHADOW_MARGIN,
      y: item.y - SHADOW_MARGIN,
      w: item.w + 2 * SHADOW_MARGIN,
      h: item.h + 2 * SHADOW_MARGIN,
    };
  }
  if (item.type !== "shape") {
    const w = "w" in item ? item.w : 0;
    const h = "h" in item ? item.h : 0;
    return { x: item.x, y: item.y, w, h };
  }
  const stroke = item.style.stroke === "none" ? 0 : item.style.strokeWidth / 2;
  const grow = Math.max(stroke, item.style.shadow === "soft" ? SHADOW_MARGIN : 0);
  return { x: item.x - grow, y: item.y - grow, w: item.w + 2 * grow, h: item.h + 2 * grow };
}

export function unionRects(rects: readonly Rect[]): Rect | null {
  let out: Rect | null = null;
  for (const r of rects) {
    if (!out) {
      out = { ...r };
      continue;
    }
    const x1 = Math.min(out.x, r.x);
    const y1 = Math.min(out.y, r.y);
    const x2 = Math.max(out.x + out.w, r.x + r.w);
    const y2 = Math.max(out.y + out.h, r.y + r.h);
    out = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  return out;
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
