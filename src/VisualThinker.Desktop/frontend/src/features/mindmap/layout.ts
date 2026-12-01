// Mind map layout (P3-02). Topic positions are computed, never stored. Pure: the caller supplies the text measurer.
// Deterministic: the same map and measurer always give the same rectangles.
import { hierarchy, tree, type HierarchyNode } from "d3-hierarchy";
import type { Rect } from "@/geometry/bounds";
import { shapeInsetBottom } from "./shapes";
import { layoutText, SIZE_PX, type LayoutOptions, type Measurer } from "@/geometry/text";
import type { Id, Label, MindMapItem, TextStyle, TopicShape } from "@/model/types";
import { children } from "./model";

/** Widest a topic's text may get before it wraps. */
export const MAX_TEXT_WIDTH = 240;
export const COLUMN_GAP = 48;
export const SIBLING_GAP = 12;
/** Gap between siblings in the top-down layout (side by side, so wider than a stacked row). */
export const DOWN_SIBLING_GAP = 24;

export type TopicLevel = "root" | "branch" | "leaf";

/** How a topic is drawn by level: root = bold 20 px pill, level 1 = boxed 14 px, deeper = underlined text. */
export const TOPIC_METRICS: Record<
  TopicLevel,
  { sizePx: number; bold: boolean; padX: number; padY: number; minW: number }
> = {
  root: { sizePx: 20, bold: true, padX: 24, padY: 12, minW: 96 },
  branch: { sizePx: 14, bold: false, padX: 14, padY: 8, minW: 64 },
  leaf: { sizePx: 14, bold: false, padX: 4, padY: 4, minW: 40 },
};

const TEXT_STYLE: TextStyle = { size: "M", align: "center", font: "inter" };

export function topicLevel(map: MindMapItem, id: Id): TopicLevel {
  const t = map.topics[id];
  if (!t || t.parentId === null) return "root";
  return t.parentId === map.rootId ? "branch" : "leaf";
}

const DEFAULT_SHAPE: Record<TopicLevel, TopicShape> = { root: "pill", branch: "box", leaf: "underline" };

/** The outline a topic is drawn with: its own choice, else the level's default. */
export function topicShape(map: MindMapItem, id: Id): TopicShape {
  return map.topics[id]?.shape ?? DEFAULT_SHAPE[topicLevel(map, id)];
}

/** Minimum padding of the shapes that hold text in a box, cloud, burst, ...; underline and plain hug the text. */
const SHAPE_PAD: Partial<Record<TopicShape, { padX: number; padY: number }>> = {
  pill: { padX: 14, padY: 8 },
  box: { padX: 14, padY: 8 },
  hexagon: { padX: 26, padY: 10 },
  cloud: { padX: 28, padY: 16 },
  bang: { padX: 34, padY: 22 },
  circle: { padX: 10, padY: 10 },
  diamond: { padX: 40, padY: 24 },
  speech: { padX: 14, padY: 8 },
  thought: { padX: 26, padY: 14 },
  note: { padX: 14, padY: 8 },
  banner: { padX: 28, padY: 8 },
  flag: { padX: 22, padY: 8 },
  badge: { padX: 26, padY: 16 },
  heart: { padX: 30, padY: 26 },
  star: { padX: 46, padY: 36 },
  shield: { padX: 22, padY: 16 },
  blob: { padX: 22, padY: 14 },
  bracket: { padX: 14, padY: 4 },
  brace: { padX: 16, padY: 4 },
  wavy: { padX: 4, padY: 6 },
  double: { padX: 4, padY: 6 },
};

/** Level metrics adjusted to the shape: boxed shapes need breathing room, underline / plain hug the text. */
export function topicMetrics(map: MindMapItem, id: Id) {
  const k = TOPIC_METRICS[topicLevel(map, id)];
  const shape = topicShape(map, id);
  if (shape === DEFAULT_SHAPE[topicLevel(map, id)]) return k;
  const roomy = SHAPE_PAD[shape];
  if (roomy) return { ...k, padX: Math.max(k.padX, roomy.padX), padY: Math.max(k.padY, roomy.padY) };
  return { ...k, padX: 4, padY: 4 };
}

/** How a topic's text is drawn: the level's defaults with the topic's own overrides applied. */
export function topicText(
  map: MindMapItem,
  id: Id,
): { label: Label; style: TextStyle; options: Required<LayoutOptions>; sizePx: number } {
  const t = map.topics[id]!;
  const k = TOPIC_METRICS[topicLevel(map, id)];
  const o = t.text;
  const sizePx = o?.size ? SIZE_PX[o.size] : k.sizePx;
  const style: TextStyle = { ...TEXT_STYLE, font: o?.font ?? "inter" };
  if (o?.italic) style.italic = true;
  const label = o?.strike ? t.label.map((r) => ({ ...r, s: true as const })) : t.label;
  return { label, style, options: { sizePx, bold: o?.bold ?? k.bold }, sizePx };
}

/** Icon edge length for a topic, and the width it takes before the text (icon plus gap); 0 without an icon. */
export function topicIconSize(map: MindMapItem, id: Id): number {
  const t = map.topics[id]!;
  return t.icon ? Math.round(topicText(map, id).sizePx * 1.25) : 0;
}
export const ICON_GAP = 6;
export function topicIconSpace(map: MindMapItem, id: Id): number {
  const size = topicIconSize(map, id);
  return size > 0 ? size + ICON_GAP : 0;
}

/** Size of a topic's box: its wrapped text plus the level's padding. */
export function topicSize(map: MindMapItem, id: Id, m: Measurer): { w: number; h: number } {
  const k = topicMetrics(map, id);
  const s = topicText(map, id);
  const space = topicIconSpace(map, id);
  const text = layoutText(s.label, s.style, MAX_TEXT_WIDTH, m, s.options);
  const lineH = Math.max(s.sizePx * 1.3, topicIconSize(map, id));
  const w = Math.max(k.minW, Math.ceil(text.width) + space + 2 * k.padX);
  const h = Math.ceil(Math.max(text.height, lineH)) + 2 * k.padY + shapeInsetBottom(topicShape(map, id));
  if (topicShape(map, id) === "circle") {
    // A circle must hold the text block's corners: its diameter is the block's diagonal plus padding.
    const d = Math.ceil(Math.hypot(Math.ceil(text.width) + space, Math.max(text.height, lineH))) + 2 * k.padX;
    return { w: Math.max(k.minW, d), h: Math.max(k.minW, d) };
  }
  return {
    w,
    h,
  };
}

interface Node {
  id: Id;
  kids: Node[];
}

function build(map: MindMapItem, id: Id, only?: Id[]): Node {
  const t = map.topics[id]!;
  const kidIds = only ?? (t.collapsed ? [] : children(map, id).map((c) => c.id));
  return { id, kids: kidIds.map((k) => build(map, k)) };
}

type Sizes = Map<Id, { w: number; h: number }>;

/**
 * One tree of rectangles, root's left edge (right) or top edge (down) at 0 along the depth axis and its centre at 0
 * along the breadth axis.
 */
function layoutTree(root: Node, sizes: Sizes, direction: "right" | "down"): Map<Id, Rect> {
  const right = direction === "right";
  const depthSize = (id: Id) => (right ? sizes.get(id)!.w : sizes.get(id)!.h);
  const breadthSize = (id: Id) => (right ? sizes.get(id)!.h : sizes.get(id)!.w);
  const gap = right ? SIBLING_GAP : DOWN_SIBLING_GAP;

  // nodeSize [1, 1]: the separation function then returns centre-to-centre distances in pixels.
  const h = tree<Node>()
    .nodeSize([1, 1])
    .separation((a: HierarchyNode<Node>, b: HierarchyNode<Node>) => {
      return (breadthSize(a.data.id) + breadthSize(b.data.id)) / 2 + gap;
    })(hierarchy<Node>(root, (n) => n.kids));

  const colMax: number[] = [];
  h.each((n) => {
    colMax[n.depth] = Math.max(colMax[n.depth] ?? 0, depthSize(n.data.id));
  });
  const start: number[] = [];
  colMax.forEach((_, d) => {
    start[d] = d === 0 ? 0 : start[d - 1]! + colMax[d - 1]! + COLUMN_GAP;
  });

  const out = new Map<Id, Rect>();
  h.each((n) => {
    const { w, h: ht } = sizes.get(n.data.id)!;
    const along = start[n.depth]!;
    const across = n.x - breadthSize(n.data.id) / 2;
    out.set(n.data.id, right ? { x: along, y: across, w, h: ht } : { x: across, y: along, w, h: ht });
  });
  return out;
}

/** Extent along the breadth axis of a laid-out tree (vertical for trees growing right, horizontal for down). */
function extent(rects: Map<Id, Rect>, direction: "right" | "down" = "right"): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of rects.values()) {
    const [a, size] = direction === "right" ? [r.y, r.h] : [r.x, r.w];
    lo = Math.min(lo, a);
    hi = Math.max(hi, a + size);
  }
  return hi - lo;
}

/**
 * Rectangles (top-left, size) of every visible topic, relative to the root's centre, which is (0, 0).
 * balanced: first-level branches go to two sides, each to the side that is shorter so far, the left side mirrored;
 * right: one tree growing right; down: one tree growing down. Collapsed branches are left out.
 */
export function layoutMindMap(map: MindMapItem, m: Measurer): Map<Id, Rect> {
  const sizes: Sizes = new Map();
  const collect = (id: Id) => {
    sizes.set(id, topicSize(map, id, m));
    if (!map.topics[id]!.collapsed) for (const c of children(map, id)) collect(c.id);
  };
  collect(map.rootId);
  const root = sizes.get(map.rootId)!;
  const out = new Map<Id, Rect>();
  if (map.topics[map.rootId]!.collapsed) {
    out.set(map.rootId, { x: -root.w / 2, y: -root.h / 2, ...root });
    return out;
  }

  if (map.layout === "balancedVertical") {
    // Like balanced, turned a quarter: first-level branches go above and below the root, each to the shorter side.
    const kids = children(map, map.rootId).map((c) => c.id);
    const side: { top: Id[]; bottom: Id[] } = { top: [], bottom: [] };
    let wt = 0;
    let wb = 0;
    for (const k of kids) {
      const own = extent(layoutTree(build(map, k), sizes, "down"), "down") + DOWN_SIBLING_GAP;
      if (wb <= wt) {
        side.bottom.push(k);
        wb += own;
      } else {
        side.top.push(k);
        wt += own;
      }
    }
    const bottomRects = layoutTree(build(map, map.rootId, side.bottom), sizes, "down");
    const topRects = layoutTree(build(map, map.rootId, side.top), sizes, "down");
    for (const [id, r] of bottomRects) out.set(id, r);
    for (const [id, r] of topRects) {
      if (id === map.rootId) continue;
      out.set(id, { ...r, y: root.h - r.y - r.h }); // mirror around the root's centre
    }
  } else if (map.layout === "balanced") {
    const kids = children(map, map.rootId).map((c) => c.id);
    const side: { left: Id[]; right: Id[] } = { left: [], right: [] };
    let hl = 0;
    let hr = 0;
    for (const k of kids) {
      const own = extent(layoutTree(build(map, k), sizes, "right")) + SIBLING_GAP;
      if (hr <= hl) {
        side.right.push(k);
        hr += own;
      } else {
        side.left.push(k);
        hl += own;
      }
    }
    const rightRects = layoutTree(build(map, map.rootId, side.right), sizes, "right");
    const leftRects = layoutTree(build(map, map.rootId, side.left), sizes, "right");
    for (const [id, r] of rightRects) out.set(id, r);
    for (const [id, r] of leftRects) {
      if (id === map.rootId) continue;
      out.set(id, { ...r, x: root.w - r.x - r.w }); // mirror around the root's centre
    }
  } else {
    for (const [id, r] of layoutTree(build(map, map.rootId), sizes, map.layout === "down" ? "down" : "right"))
      out.set(id, r);
  }

  // Shift so the root's centre is the origin.
  const rr = out.get(map.rootId)!;
  const cx = rr.x + rr.w / 2;
  const cy = rr.y + rr.h / 2;
  for (const [id, r] of out) out.set(id, { ...r, x: r.x - cx, y: r.y - cy });
  return out;
}
