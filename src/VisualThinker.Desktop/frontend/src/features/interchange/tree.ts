// The neutral shape every mind map import/export format is converted to and from.
import { children } from "@/features/mindmap/model";
import type { MindMapItem } from "@/model/types";

export interface OutlineNode {
  text: string;
  children: OutlineNode[];
}

/** Largest tree an import will build; a bigger file is refused rather than freezing the page. */
export const MAX_NODES = 5000;

export const countNodes = (n: OutlineNode): number => 1 + n.children.reduce((a, c) => a + countNodes(c), 0);

const textOf = (map: MindMapItem, id: string): string =>
  (map.topics[id]?.label ?? [])
    .map((r) => r.t)
    .join("")
    .replace(/\s*\n\s*/g, " ")
    .trim();

/** A mind map as a tree of plain text (styling, icons and cross-links are not carried). */
export function mapToTree(map: MindMapItem): OutlineNode {
  const walk = (id: string): OutlineNode => ({
    text: textOf(map, id),
    children: children(map, id).map((c) => walk(c.id)),
  });
  return walk(map.rootId);
}

/**
 * Several top-level nodes become the branches of one synthetic root; a single top-level node is the root itself.
 * Null when there is nothing.
 */
export function toSingleRoot(top: OutlineNode[], rootText: string): OutlineNode | null {
  const real = top.filter((n) => n.text !== "" || n.children.length > 0);
  if (real.length === 0) return null;
  return real.length === 1 ? real[0]! : { text: rootText, children: real };
}
