// The board filter: which nodes (shapes, stickies, images, mind map topics) are shown. It is a view over the
// document and never changes it, so hidden nodes keep their place and are still saved and exported.
import { branchHue, children } from "@/features/mindmap/model";
import type { ColorRef, DocState, Id, Label, MindMapItem } from "@/model/types";

export interface BoardFilter {
  /** Show only the nodes that match the conditions, or hide them. */
  mode: "show" | "hide";
  text: string;
  icon: "any" | "with" | "without";
  /** Icon keys (see FilterNode.icon); when any are picked, a node must have one of them. */
  icons: string[];
  /** Colour keys (see FilterNode.color); empty means any colour. */
  colors: string[];
}

export const NO_FILTER: BoardFilter = { mode: "show", text: "", icon: "any", icons: [], colors: [] };

export const isFiltering = (f: BoardFilter) =>
  f.text.trim() !== "" || f.icon !== "any" || f.icons.length > 0 || f.colors.length > 0;

/** A node as the filter sees it. `key` is also its React Flow node id. */
export interface FilterNode {
  key: string;
  text: string;
  /** "icon:star" (a topic icon), "symbol:database" (an architecture symbol) or null. */
  icon: string | null;
  /** "hue:sky", "sticky:butter" or a custom "#A1B2C3"; null when the node has no colour. */
  color: string | null;
}

type Doc = Pick<DocState, "order" | "items">;

const plain = (label: Label) => label.map((run) => run.t).join("");
const fold = (s: string) => s.normalize().toLowerCase();
const colorKey = (c: ColorRef): string | null =>
  c === "none" ? null : c.startsWith("#") ? c.toUpperCase() : `hue:${c.split(".")[0]}`;

const topicNodeKey = (mapId: Id, topicId: Id) => `${mapId}:${topicId}`;

function topicNode(map: MindMapItem, topicId: Id): FilterNode {
  const topic = map.topics[topicId]!;
  return {
    key: topicNodeKey(map.id, topicId),
    text: plain(topic.label),
    icon: topic.icon ? `icon:${topic.icon}` : null,
    color: `hue:${branchHue(map, topicId)}`,
  };
}

/** Every node on the board, including topics inside collapsed branches. */
export function filterNodes(doc: Doc): FilterNode[] {
  const nodes: FilterNode[] = [];
  for (const id of doc.order) {
    const item = doc.items[id];
    if (item?.type === "shape")
      nodes.push({
        key: id,
        text: plain(item.label),
        icon: item.symbol ? `symbol:${item.symbol}` : null,
        color: colorKey(item.style.fill) ?? colorKey(item.style.stroke),
      });
    else if (item?.type === "sticky")
      nodes.push({ key: id, text: plain(item.label), icon: null, color: `sticky:${item.color}` });
    else if (item?.type === "image") nodes.push({ key: id, text: "", icon: null, color: null });
    else if (item?.type === "mindmap")
      for (const topicId of Object.keys(item.topics)) nodes.push(topicNode(item, topicId));
  }
  return nodes;
}

export function matches(node: FilterNode, filter: BoardFilter): boolean {
  const needle = fold(filter.text.trim());
  if (needle && !fold(node.text).includes(needle)) return false;
  if (filter.icon !== "any" && (node.icon !== null) !== (filter.icon === "with")) return false;
  if (filter.icons.length > 0 && (node.icon === null || !filter.icons.includes(node.icon))) return false;
  return filter.colors.length === 0 || (node.color !== null && filter.colors.includes(node.color));
}

export interface FilterResult {
  /** Node keys not drawn. */
  hidden: ReadonlySet<string>;
  /** Topics that do not pass themselves but are drawn, faded, to connect a passing topic below them to its map. */
  context: ReadonlySet<string>;
}

export const NOTHING_FILTERED: FilterResult = { hidden: new Set(), context: new Set() };

/**
 * Applies the filter. Nodes not in `known` (created after the filter was set) and the node being edited always show,
 * so a new or half-typed node never vanishes under the person making it.
 */
export function applyFilter(
  doc: Doc,
  filter: BoardFilter,
  known: ReadonlySet<string>,
  editing: string | null = null,
): FilterResult {
  if (!isFiltering(filter)) return NOTHING_FILTERED;
  const hidden = new Set<string>();
  for (const node of filterNodes(doc)) {
    const passes = matches(node, filter) === (filter.mode === "show");
    if (!passes && node.key !== editing && known.has(node.key)) hidden.add(node.key);
  }
  const context = new Set<string>();
  for (const id of doc.order) {
    const map = doc.items[id];
    if (map?.type !== "mindmap") continue;
    const walk = (topicId: Id): boolean => {
      let below = false;
      for (const child of children(map, topicId)) below = walk(child.id) || below;
      const key = topicNodeKey(map.id, topicId);
      if (!hidden.has(key)) return true;
      if (!below) return false;
      hidden.delete(key);
      context.add(key);
      return true;
    };
    walk(map.rootId);
  }
  return { hidden, context };
}

/** True when the item has nothing left on screen: its node, or for a mind map every topic. */
export function isItemHidden(doc: Doc, hidden: ReadonlySet<string>, id: Id): boolean {
  const item = doc.items[id];
  if (item?.type !== "mindmap") return hidden.has(id);
  return Object.keys(item.topics).every((topicId) => hidden.has(topicNodeKey(id, topicId)));
}
