// Copy style / paste style (P4-06). A style clip remembers the look of one item; it can only be pasted onto items of
// the same kind (shape to shape, sticky to sticky, connector to connector).
import type { ConnectorItem, Item, ShapeItem, ShapeStyle, StickyItem } from "@/model/types";

export type StyleClip =
  | { kind: "shape"; style: ShapeStyle }
  | { kind: "sticky"; color: StickyItem["color"]; font: StickyItem["font"] }
  | {
      kind: "connector";
      routing: ConnectorItem["routing"];
      start: ConnectorItem["start"];
      end: ConnectorItem["end"];
      stroke: ConnectorItem["stroke"];
      strokeWidth: ConnectorItem["strokeWidth"];
      strokeStyle: ConnectorItem["strokeStyle"];
    };

/** The style of an item, or null for kinds that have none (images, mind maps). */
export function copyStyleOf(item: Item): StyleClip | null {
  switch (item.type) {
    case "shape":
      return { kind: "shape", style: structuredClone(item.style) };
    case "sticky":
      return { kind: "sticky", color: item.color, font: item.font };
    case "connector":
      return {
        kind: "connector",
        routing: item.routing,
        start: item.start,
        end: item.end,
        stroke: item.stroke,
        strokeWidth: item.strokeWidth,
        strokeStyle: item.strokeStyle,
      };
    default:
      return null;
  }
}

/** Applies the clip to an item (a draft inside `apply`); returns false when the kinds do not match. */
export function applyStyleTo(item: Item, clip: StyleClip): boolean {
  if (item.type === "shape" && clip.kind === "shape") {
    const s = item as ShapeItem;
    const next = structuredClone(clip.style);
    // A text-only shape keeps its invisible box; the text look still comes across.
    if (s.kind === "text") {
      next.fill = "none";
      next.stroke = "none";
    }
    s.style = next;
    if (next.cornerRadius > 0 && s.kind === "rectangle") s.kind = "roundedRectangle";
    if (next.cornerRadius === 0 && s.kind === "roundedRectangle") s.kind = "rectangle";
    return true;
  }
  if (item.type === "sticky" && clip.kind === "sticky") {
    item.color = clip.color;
    item.font = clip.font;
    return true;
  }
  if (item.type === "connector" && clip.kind === "connector") {
    item.routing = clip.routing;
    item.start = clip.start;
    item.end = clip.end;
    item.stroke = clip.stroke;
    item.strokeWidth = clip.strokeWidth;
    item.strokeStyle = clip.strokeStyle;
    return true;
  }
  return false;
}
