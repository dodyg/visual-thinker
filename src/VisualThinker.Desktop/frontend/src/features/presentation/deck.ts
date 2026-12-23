import { cachedBackground } from "@/features/backgrounds/backgrounds";
import { getMeasurer } from "@/canvas/measurer";
import { currentOptions } from "@/features/export/exportActions";
import { toSvg } from "@/features/export/toSvg";
import { assetDataUri } from "@/features/files/assets";
import { translate } from "@/features/i18n/i18n";
import { mapLayout, absoluteRect } from "@/features/mindmap/geometry";
import { children, removeBranch } from "@/features/mindmap/model";
import { intersects, itemBounds, type Rect } from "@/geometry/bounds";
import type { ConnectorEnd, DocState } from "@/model/types";
import { useUiStore } from "@/store/uiStore";
import { buildSlides, planSlides, type Slide } from "./slides";

const t = (key: string) => translate(useUiStore.getState().language, key);
export const slideLabels = () => ({
  overview: t("present.overview"),
  map: t("present.map"),
  image: t("present.image"),
  item: t("present.item"),
});

/** Filter before layout and serialization. Overview and map frames must never bring excluded content back. */
export function presentationDoc(doc: DocState): DocState {
  const hidden = new Set(doc.slidePlan?.hidden);
  if (!hidden.size) return doc;
  const items = { ...doc.items };
  for (const item of Object.values(items)) {
    if (hidden.has(`item:${item.id}`) || hidden.has(`map:${item.id}`)) {
      delete items[item.id];
    } else if (item.type === "mindmap") {
      let map = item;
      // Check saved keys even if a branch no longer has a separate slide.
      for (const topic of Object.values(item.topics)) {
        if (topic.parentId !== null && hidden.has(`branch:${item.id}:${topic.id}`)) {
          map = removeBranch(map, topic.id)!;
        }
      }
      items[item.id] = map;
    }
  }
  const included = ({ itemId, topicId }: ConnectorEnd) => {
    const item = items[itemId];
    return item && (!topicId || (item.type === "mindmap" && item.topics[topicId]));
  };
  for (const item of Object.values(items)) {
    if (item.type === "connector" && (!included(item.source) || !included(item.target)))
      delete items[item.id];
  }
  return { ...doc, items, order: doc.order.filter((id) => items[id]) };
}

export function slideList(doc: DocState, selectionOnly = false) {
  const automatic = buildSlides(doc, getMeasurer(), slideLabels());
  const custom = selectionOnly ? [] : (doc.slidePlan?.frames ?? []);
  return planSlides([...automatic, ...custom], doc.slidePlan);
}

/** Reveal in reading order, with each connector appearing when both ends are visible. */
function stepsFor(doc: DocState, rect: Rect, topics: Map<string, Map<string, number>>): number[][] {
  const nodes = doc.order
    .flatMap((id, i) => {
      const item = doc.items[id];
      if (!item || item.type === "connector") return [];
      const box = itemBounds(item, doc, getMeasurer());
      return box && intersects(rect, box) ? [{ id, i, box }] : [];
    })
    .sort((a, b) => Math.round(a.box.y / 80) - Math.round(b.box.y / 80) || a.box.x - b.box.x);
  const at = new Map<string, number>();
  const steps: number[][] = [];
  for (const node of nodes) {
    const item = doc.items[node.id];
    at.set(node.id, steps.length);
    if (item?.type !== "mindmap") {
      steps.push([node.i]);
      continue;
    }
    const layout = mapLayout(item, getMeasurer());
    const visit = (id: string) => {
      const box = layout.get(id);
      if (!box) return;
      if (intersects(rect, absoluteRect(item, box))) {
        at.set(item.id + ":" + id, steps.length);
        steps.push([topics.get(item.id)!.get(id)!]);
      }
      for (const child of children(item, id)) visit(child.id);
    };
    visit(item.rootId);
  }
  const index = (end: ConnectorEnd) =>
    at.get(end.topicId ? end.itemId + ":" + end.topicId : end.itemId) ?? -1;
  doc.order.forEach((id, i) => {
    const edge = doc.items[id];
    if (edge?.type !== "connector") return;
    const step = Math.max(index(edge.source), index(edge.target));
    if (step >= 0) steps[step]!.push(i);
  });
  return steps;
}

export function artwork(doc: DocState, topics?: Map<string, Map<string, number>>) {
  const options = {
    ...currentOptions(),
    scope: "board" as const,
    padding: 0 as const,
    grid: false,
    background: "canvas" as const,
  };
  return toSvg({
    doc,
    options,
    selection: new Set(),
    measurer: getMeasurer(),
    imageHref: assetDataUri,
    backdropHref: cachedBackground(doc.canvas.background),
    ...(topics && { topicLayers: topics, layers: new Map(doc.order.map((id, i) => [id, i])) }),
  });
}

/** All output paths use the same filtered artwork. Speaker notes never enter this object. */
export function buildDeck(original: DocState, selectionOnly = false) {
  const visible = slideList(original, selectionOnly)
    .filter((e) => selectionOnly || !e.hidden)
    .map((e) => e.slide);
  const doc = selectionOnly ? original : presentationDoc(original);
  const plan = doc.slidePlan;
  const frames =
    doc === original
      ? visible
      : [
          ...buildSlides(doc, getMeasurer(), slideLabels(), new Set(visible.map((s) => s.key))),
          ...(plan?.frames ?? []),
        ];
  const byKey = new Map(frames.map((s) => [s.key, s]));
  const details = new Map(plan?.details?.map((d) => [d.key, d]));
  const topics = new Map<string, Map<string, number>>();
  let layer = doc.order.length;
  for (const item of Object.values(doc.items)) {
    if (item.type === "mindmap")
      topics.set(item.id, new Map(Object.keys(item.topics).map((id) => [id, layer++])));
  }
  const slides: Slide[] = [];
  for (const entry of visible) {
    const slide: Slide | undefined = byKey.get(entry.key);
    if (!slide) continue;
    const settings = details.get(slide.key);
    const shown = { ...slide };
    if (settings?.spotlight) shown.spotlight = slide.focus ?? slide.rect;
    if (settings?.reveal) {
      const steps = stepsFor(doc, slide.rect, topics);
      if (steps.length > 1) shown.steps = steps;
    }
    slides.push(shown);
  }
  const duration = plan?.transition === "cut" ? 0 : plan?.transition === "slow" ? 900 : 450;
  const picture = slides.length ? artwork(doc, slides.some((s) => s.steps) ? topics : undefined) : null;
  return { slides, picture, duration };
}
