// Mind map structure operations (P3-01). Pure and immutable: each returns a new map (or null when refused) and never
// touches the store. Topic positions are not here; see layout.ts.
import { newId } from "@/model/ids";
import type { Hue, Id, MindMapItem, Topic } from "@/model/types";

/** Branch colours in palette order, Slate skipped: first-level branch i gets BRANCH_HUES[i % 9]. */
export const BRANCH_HUES: readonly Hue[] = [
  "sky",
  "indigo",
  "lavender",
  "magenta",
  "teal",
  "forest",
  "rose",
  "tangerine",
  "sunflower",
];

type Topics = MindMapItem["topics"];

/** Children of a topic, sorted by `order`. */
export function children(map: MindMapItem, id: Id): Topic[] {
  return Object.values(map.topics)
    .filter((t) => t.parentId === id)
    .sort((a, b) => a.order - b.order);
}

/** A topic and every topic below it, parents before children. */
function subtree(map: MindMapItem, id: Id): Id[] {
  const out: Id[] = [];
  const walk = (cur: Id) => {
    out.push(cur);
    for (const c of children(map, cur)) walk(c.id);
  };
  if (map.topics[id]) walk(id);
  return out;
}

/** Rewrites `order` of the given parent's children as 0..n-1 in the given sequence. */
function renumber(topics: Topics, parentId: Id, sequence: Id[]): Topics {
  const next = { ...topics };
  sequence.forEach((tid, i) => {
    const t = next[tid]!;
    if (t.parentId !== parentId || t.order !== i) next[tid] = { ...t, parentId, order: i };
  });
  return next;
}

const withTopics = (map: MindMapItem, topics: Topics): MindMapItem => ({ ...map, topics });

/** Adds an empty topic as the last child of `parentId`. Null when the parent does not exist. */
export function addChild(map: MindMapItem, parentId: Id): [MindMapItem, Id] | null {
  if (!map.topics[parentId]) return null;
  const id = newId();
  const order = children(map, parentId).length;
  return [withTopics(map, { ...map.topics, [id]: { id, parentId, order, label: [] } }), id];
}

/** Adds an empty topic next to `id`, below (after) or above (before) it. On the root it acts as addChild. */
export function addSibling(map: MindMapItem, id: Id, where: "below" | "above"): [MindMapItem, Id] | null {
  const t = map.topics[id];
  if (!t) return null;
  if (t.parentId === null) return addChild(map, id);
  const sibs = children(map, t.parentId).map((s) => s.id);
  const at = sibs.indexOf(id) + (where === "below" ? 1 : 0);
  const nid = newId();
  sibs.splice(at, 0, nid);
  const topics: Topics = { ...map.topics, [nid]: { id: nid, parentId: t.parentId, order: at, label: [] } };
  return [withTopics(map, renumber(topics, t.parentId, sibs)), nid];
}

/**
 * Removes a topic and everything below it, closing the gap in its siblings' order. Returns null for the root: the
 * caller deletes the whole map item instead. A missing topic returns the map unchanged.
 */
export function removeBranch(map: MindMapItem, id: Id): MindMapItem | null {
  const t = map.topics[id];
  if (!t) return map;
  if (t.parentId === null) return null;
  const topics = { ...map.topics };
  for (const gone of subtree(map, id)) delete topics[gone];
  const rest = children(map, t.parentId)
    .map((s) => s.id)
    .filter((s) => s !== id);
  return withTopics(map, renumber(topics, t.parentId, rest));
}

/** True when `maybe` is `id` or lies below it. */
export const isInBranch = (map: MindMapItem, id: Id, maybe: Id): boolean => subtree(map, id).includes(maybe);

/**
 * Moves a topic (with its branch) under `newParentId` at `index` among that parent's other children (clamped).
 * Null when refused: the root cannot move, and a topic cannot go under itself or one of its descendants.
 */
export function reparent(map: MindMapItem, id: Id, newParentId: Id, index: number): MindMapItem | null {
  const t = map.topics[id];
  if (!t || !map.topics[newParentId] || t.parentId === null) return null;
  if (isInBranch(map, id, newParentId)) return null;
  const oldParent = t.parentId;
  const oldSeq = children(map, oldParent)
    .map((s) => s.id)
    .filter((s) => s !== id);
  const newSeq = (oldParent === newParentId ? oldSeq : children(map, newParentId).map((s) => s.id)).slice();
  newSeq.splice(Math.max(0, Math.min(index, newSeq.length)), 0, id);
  let topics = map.topics;
  if (oldParent !== newParentId) topics = renumber(topics, oldParent, oldSeq);
  topics = renumber(topics, newParentId, newSeq);
  return withTopics(map, topics);
}

/** Collapses or expands a topic. A topic without children cannot be collapsed. */
export function toggleCollapse(map: MindMapItem, id: Id): MindMapItem {
  const t = map.topics[id];
  if (!t) return map;
  if (t.collapsed) {
    const rest: Topic = { ...t };
    delete rest.collapsed;
    return withTopics(map, { ...map.topics, [id]: rest });
  }
  if (children(map, id).length === 0) return map;
  return withTopics(map, { ...map.topics, [id]: { ...t, collapsed: true } });
}

/** Topics to draw, parents before children in sibling order; branches below a collapsed topic are left out. */
export function visibleTopics(map: MindMapItem): Topic[] {
  const out: Topic[] = [];
  const walk = (id: Id) => {
    const t = map.topics[id];
    if (!t) return;
    out.push(t);
    if (!t.collapsed) for (const c of children(map, id)) walk(c.id);
  };
  walk(map.rootId);
  return out;
}

/** How many topics a collapsed topic hides (all its descendants); 0 when it is not collapsed. */
export function hiddenCount(map: MindMapItem, id: Id): number {
  const t = map.topics[id];
  return t?.collapsed ? subtree(map, id).length - 1 : 0;
}

/**
 * The colour of a topic's branch: the nearest `color` override going up, else the hue of its first-level ancestor by
 * that ancestor's position (palette order, Slate skipped, cycling). The root is Slate.
 */
export function branchHue(map: MindMapItem, id: Id): Hue {
  let cur = map.topics[id];
  while (cur) {
    if (cur.color) return cur.color;
    if (cur.parentId === null) return "slate";
    if (cur.parentId === map.rootId) return BRANCH_HUES[cur.order % BRANCH_HUES.length]!;
    cur = map.topics[cur.parentId];
  }
  return "slate";
}
