// Presentation mode steps through "slides": areas of the board shown one after another. Slides are worked out from the
// board itself, so there is nothing to set up: an overview first, then each mind map (the whole map, then each of its
// main branches), then every other note, shape and image in reading order.
import { itemBounds, unionRects, type Rect } from "@/geometry/bounds";
import type { Measurer } from "@/geometry/text";
import { absoluteRect, mapLayout } from "@/features/mindmap/geometry";
import { children } from "@/features/mindmap/model";
import type { DocState, Id, Item, Label, MindMapItem, SlidePlan } from "@/model/types";

export interface Slide {
  /** Tight bounds before padding, for the spotlight. */
  focus?: Rect;
  /** Item indices revealed together on each advance. */
  steps?: number[][];
  spotlight?: Rect;
  /**
   * Names the slide across edits, so a saved order still fits after the board changes: "overview", "map:<id>",
   * "branch:<map id>:<topic id>" or "item:<id>".
   */
  key: string;
  title: string;
  /** The area to bring into view, in board coordinates. */
  rect: Rect;
}

/** A slide is never smaller than this, so a single small shape is shown at a sensible size, not blown up. */
export const MIN_SLIDE = { w: 480, h: 300 };

export const OVERVIEW = "overview";

/** Items whose tops are within this many pixels are on the same "row" when reading order is worked out. */
const ROW = 160;

const textOf = (label: Label): string =>
  label
    .map((r) => r.t)
    .join("")
    .replace(/\s+/g, " ")
    .trim();

/** The rect grown (around its centre) to at least the minimum slide size. */
export function withMinimumSize(r: Rect): Rect {
  const w = Math.max(r.w, MIN_SLIDE.w);
  const h = Math.max(r.h, MIN_SLIDE.h);
  return { x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, w, h };
}

/** Topic ids of a branch: the topic and everything visible below it. */
function branch(map: MindMapItem, id: Id, shown: ReadonlySet<Id>): Id[] {
  const out: Id[] = [];
  const walk = (cur: Id) => {
    if (!shown.has(cur)) return;
    out.push(cur);
    for (const c of children(map, cur)) walk(c.id);
  };
  walk(id);
  return out;
}

function mapSlides(map: MindMapItem, measurer: Measurer, fallback: string, retain?: ReadonlySet<string>): Slide[] {
  const layout = mapLayout(map, measurer);
  const rectOf = (ids: Id[]) =>
    unionRects(ids.flatMap((id) => (layout.has(id) ? [absoluteRect(map, layout.get(id)!)] : [])));
  const shown = new Set(layout.keys());
  const whole = rectOf([...shown]);
  if (!whole) return [];
  const rootTitle = textOf(map.topics[map.rootId]?.label ?? []) || fallback;
  const slides: Slide[] = [{ key: `map:${map.id}`, title: rootTitle, rect: whole }];
  const mains = children(map, map.rootId).filter((c) => shown.has(c.id));
  // A map with a single branch is already fully shown by its first slide.
  if (mains.length > 1 || (mains.length === 1 && retain?.has(`branch:${map.id}:${mains[0]!.id}`))) {
    for (const main of mains) {
      const rect = rectOf(branch(map, main.id, shown));
      if (rect) slides.push({ key: `branch:${map.id}:${main.id}`, title: textOf(main.label) || rootTitle, rect });
    }
  }
  return slides;
}

function describe(item: Item, imageTitle: string): string {
  if (item.type === "shape" || item.type === "sticky") return textOf(item.label);
  return item.type === "image" ? imageTitle : "";
}

/**
 * The slides for a board, or none when it is empty. `labels` are the words used for slides that have no text of their
 * own (so they can be translated by the caller).
 */
export function buildSlides(
  doc: Pick<DocState, "items" | "order">,
  measurer: Measurer,
  labels: { overview: string; map: string; image: string; item: string },
  // Keep existing overview and branch frames when pruning hidden content leaves only one child.
  retain?: ReadonlySet<string>,
): Slide[] {
  const items = doc.order.flatMap((id) => (doc.items[id] ? [doc.items[id]] : []));
  const all = unionRects(items.flatMap((i) => itemBounds(i, doc, measurer) ?? []));
  if (!all) return [];

  const positioned = items
    .filter((i) => i.type !== "connector")
    .flatMap((i) => {
      const rect = itemBounds(i, doc, measurer);
      return rect ? [{ item: i, rect }] : [];
    });
  const byReading = (a: { rect: Rect }, b: { rect: Rect }) =>
    Math.round(a.rect.y / ROW) - Math.round(b.rect.y / ROW) || a.rect.x - b.rect.x;

  const maps = positioned.filter((e) => e.item.type === "mindmap").sort(byReading);
  const others = positioned
    .filter((e) => e.item.type !== "mindmap")
    // Unlabelled shapes (spacers, decorations) do not make a slide; notes and images always do.
    .filter((e) => e.item.type !== "shape" || describe(e.item, labels.image) !== "")
    .sort(byReading);

  const slides: Slide[] = [
    ...maps.flatMap((e) => mapSlides(e.item as MindMapItem, measurer, labels.map, retain)),
    ...others.map((e) => ({
      key: `item:${e.item.id}`,
      title: describe(e.item, labels.image) || labels.item,
      rect: e.rect,
    })),
  ].map((s) => ({ ...s, focus: s.rect, rect: withMinimumSize(s.rect) }));

  if (slides.length === 0) return [{ key: OVERVIEW, title: labels.overview, rect: withMinimumSize(all) }];
  // The overview opens the show, unless it would only repeat the one and only slide.
  return slides.length > 1 || retain?.has(OVERVIEW)
    ? [{ key: OVERVIEW, title: labels.overview, rect: withMinimumSize(all) }, ...slides]
    : slides;
}

export interface PlannedSlide {
  slide: Slide;
  hidden: boolean;
}

/**
 * The slides in the order a plan chooses. Slides the plan does not know (new since it was saved) follow at the end, in
 * their own order; keys of slides that no longer exist are ignored. With no plan the slides keep their own order.
 */
export function planSlides(slides: readonly Slide[], plan: SlidePlan | undefined): PlannedSlide[] {
  if (!plan) return slides.map((slide) => ({ slide, hidden: false }));
  const byKey = new Map(slides.map((s) => [s.key, s]));
  const known = plan.order.flatMap((k) => (byKey.has(k) ? [byKey.get(k)!] : []));
  const placed = new Set(known.map((s) => s.key));
  const rest = slides.filter((s) => !placed.has(s.key));
  const hidden = new Set(plan.hidden);
  return [...known, ...rest].map((slide) => ({ slide, hidden: hidden.has(slide.key) }));
}

/** The plan for a list as it now stands (every slide named, in order, with the hidden ones). */
export function planOf(list: readonly PlannedSlide[]): SlidePlan {
  return { order: list.map((e) => e.slide.key), hidden: list.filter((e) => e.hidden).map((e) => e.slide.key) };
}

/** Moves the entry at `from` to position `to` (both within the list). */
export function moveEntry<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}
