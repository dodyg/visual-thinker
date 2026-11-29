// Tidy up (P2-06): layered auto-layout of flowchart shapes with ELK. The layout itself is pure and takes the ELK
// instance as an argument, so tests use the in-process build and the app uses the Web Worker (elkWorker.ts).
import type { ELK, ElkNode } from "elkjs/lib/elk-api";
import { attachRect } from "@/geometry/connectorLayout";
import type { DocState, Id } from "@/model/types";

export type TidyDirection = "DOWN" | "RIGHT";
export type Positions = Record<Id, { x: number; y: number }>;
type Doc = Pick<DocState, "items" | "order">;

export const ELK_OPTIONS = (direction: TidyDirection): Record<string, string> => ({
  "elk.algorithm": "layered",
  "elk.direction": direction,
  "elk.layered.spacing.nodeNodeBetweenLayers": "64",
  "elk.spacing.nodeNode": "48",
  "elk.edgeRouting": "ORTHOGONAL",
});

const isShape = (doc: Doc, id: Id) => doc.items[id]?.type === "shape";

/**
 * Which shapes to lay out: the selected shapes, or, when exactly one shape is selected, every shape connected to it
 * (directly or through others).
 */
export function tidyTargets(doc: Doc, selection: Iterable<Id>): Id[] {
  const shapes = [...selection].filter((id) => isShape(doc, id));
  if (shapes.length !== 1) return shapes;
  const seen = new Set<Id>(shapes);
  const queue = [...shapes];
  while (queue.length > 0) {
    const cur = queue.pop()!;
    for (const cid of doc.order) {
      const c = doc.items[cid];
      if (c?.type !== "connector") continue;
      const other =
        c.source.itemId === cur ? c.target.itemId : c.target.itemId === cur ? c.source.itemId : null;
      if (other && isShape(doc, other) && !seen.has(other)) {
        seen.add(other);
        queue.push(other);
      }
    }
  }
  return [...seen];
}

/**
 * New top-left positions for `ids`, laid out by ELK between the connectors that join them. The result keeps the
 * original selection's top-left corner. Sizes, text and connections are never changed.
 */
export async function computeTidy(
  elk: Pick<ELK, "layout">,
  doc: Doc,
  ids: Id[],
  direction: TidyDirection,
): Promise<Positions> {
  const set = new Set(ids);
  const rects = new Map(
    ids.flatMap((id) => {
      const r = attachRect(doc.items[id]);
      return r ? [[id, r] as const] : [];
    }),
  );
  if (rects.size === 0) return {};

  const graph: ElkNode = {
    id: "root",
    layoutOptions: ELK_OPTIONS(direction),
    children: [...rects].map(([id, r]) => ({ id, width: r.w, height: r.h })),
    edges: doc.order.flatMap((cid) => {
      const c = doc.items[cid];
      if (c?.type !== "connector") return [];
      const { itemId: s } = c.source;
      const { itemId: t } = c.target;
      if (s === t || !rects.has(s) || !rects.has(t) || !set.has(s) || !set.has(t)) return [];
      return [{ id: cid, sources: [s], targets: [t] }];
    }),
  };

  const laid = await elk.layout(graph);
  const out: Positions = {};
  for (const n of laid.children ?? []) out[n.id] = { x: n.x ?? 0, y: n.y ?? 0 };

  const x0 = Math.min(...[...rects.values()].map((r) => r.x));
  const y0 = Math.min(...[...rects.values()].map((r) => r.y));
  const lx = Math.min(...Object.values(out).map((p) => p.x));
  const ly = Math.min(...Object.values(out).map((p) => p.y));
  for (const p of Object.values(out)) {
    p.x = Math.round(p.x - lx + x0);
    p.y = Math.round(p.y - ly + y0);
  }
  return out;
}
