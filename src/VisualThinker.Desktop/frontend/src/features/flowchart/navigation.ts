// Keyboard navigation between connected shapes (P2-05). Pure: no React, no store.
import type { DocState, Id } from "@/model/types";

type Doc = Pick<DocState, "items" | "order">;

const centre = (doc: Doc, id: Id) => {
  const it = doc.items[id];
  return it && "w" in it && "x" in it ? { x: it.x + it.w / 2, y: it.y + it.h / 2 } : { x: 0, y: 0 };
};

/** Top-to-bottom, then left-to-right. */
function byPosition(doc: Doc, ids: Id[]): Id[] {
  return [...ids].sort((a, b) => {
    const pa = centre(doc, a);
    const pb = centre(doc, b);
    return pa.y - pb.y || pa.x - pb.x;
  });
}

/**
 * The shapes connected to `id`: the targets of its outgoing connectors in position order, then the sources of its
 * incoming ones in position order. A shape appears once even when joined both ways.
 */
export function connectedShapes(doc: Doc, id: Id): Id[] {
  const out: Id[] = [];
  const inn: Id[] = [];
  for (const cid of doc.order) {
    const c = doc.items[cid];
    if (c?.type !== "connector") continue;
    if (c.source.itemId === id && c.target.itemId !== id) out.push(c.target.itemId);
    else if (c.target.itemId === id && c.source.itemId !== id) inn.push(c.source.itemId);
  }
  const seen = new Set<Id>();
  return [...byPosition(doc, out), ...byPosition(doc, inn)].filter((x) => {
    if (seen.has(x) || !doc.items[x]) return false;
    seen.add(x);
    return true;
  });
}

/**
 * Tab goes to the first connected shape (following the chart forwards; a shape with no outgoing connector falls back
 * to its source), Shift+Tab to the last one (back along the chart). Null when the shape has no connections.
 */
export function navigate(doc: Doc, id: Id, direction: "next" | "previous"): Id | null {
  const list = connectedShapes(doc, id);
  if (list.length === 0) return null;
  return direction === "next" ? list[0]! : list.at(-1)!;
}
