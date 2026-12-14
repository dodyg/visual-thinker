// Pure helpers for the in-app clipboard: no store, no DOM.
import { newId } from "@/model/ids";
import type { AssetRef, DocState, Group, Id, Item, Label } from "@/model/types";

/** A copied selection: items (in z-order), the connectors fully inside it, their groups and asset refs. */
export interface Fragment {
  items: Item[];
  groups: Group[];
  assets: AssetRef[];
}

/** Marker written when the copied items carry no text, so an empty system clipboard is not mistaken for ours. */
export const EMPTY_TEXT_MARKER = "​";

const clone = <T>(v: T): T => structuredClone(v);

/**
 * Copies the selected items plus connectors whose BOTH ends are inside the selection, the groups those items belong
 * to (with their ancestors), and the assets of copied images.
 */
export function extractFragment(doc: DocState, ids: Iterable<Id>): Fragment {
  const chosen = new Set<Id>();
  for (const id of ids) if (doc.items[id]) chosen.add(id);
  const items: Item[] = [];
  for (const id of doc.order) {
    const item = doc.items[id];
    if (!item) continue;
    if (item.type === "connector") {
      if (chosen.has(item.source.itemId) && chosen.has(item.target.itemId)) items.push(clone(item));
    } else if (chosen.has(id)) {
      items.push(clone(item));
    }
  }

  const groupIds = new Set<Id>();
  for (const item of items) {
    let g = item.groupId;
    while (g && doc.groups[g] && !groupIds.has(g)) {
      groupIds.add(g);
      g = doc.groups[g]!.parentId;
    }
  }
  const groups = [...groupIds].map((g) => clone(doc.groups[g]!));

  const assetIds = new Set(items.flatMap((i) => (i.type === "image" ? [i.assetId] : [])));
  const assets = [...assetIds].flatMap((a) => (doc.assets[a] ? [clone(doc.assets[a])] : []));
  return { items, groups, assets };
}

function labelText(label: Label): string {
  return label.map((r) => r.t).join("");
}

/** Plain text of all labels in a fragment, one per line, for the system clipboard. */
export function fragmentText(fragment: Fragment): string {
  const lines: string[] = [];
  for (const item of fragment.items) {
    if (item.type === "shape" || item.type === "sticky") lines.push(labelText(item.label));
    else if (item.type === "mindmap")
      for (const t of Object.values(item.topics)) lines.push(labelText(t.label));
    else if (item.type === "connector" && item.label) lines.push(labelText(item.label.text));
  }
  const text = lines.filter((l) => l !== "").join("\n");
  return text === "" ? EMPTY_TEXT_MARKER : text;
}

/**
 * Gives a fragment fresh ids and moves it by (dx, dy). Group ids, group parents and connector ends are remapped to
 * the new ids. Topic ids inside mind maps are local to their mind map and stay as they are; asset ids are shared.
 */
export function remapFragment(
  fragment: Fragment,
  dx: number,
  dy: number,
  makeId: () => Id = newId,
): Fragment {
  const idMap = new Map<Id, Id>();
  const groupMap = new Map<Id, Id>();
  for (const item of fragment.items) idMap.set(item.id, makeId());
  for (const g of fragment.groups) groupMap.set(g.id, makeId());

  const items = fragment.items.map((src) => {
    const item = clone(src);
    item.id = idMap.get(src.id)!;
    if (item.groupId) {
      const g = groupMap.get(item.groupId);
      if (g) item.groupId = g;
      else delete item.groupId;
    }
    if (item.type === "connector") {
      if (item.bend) {
        item.bend.x += dx;
        item.bend.y += dy;
      }
      item.source.itemId = idMap.get(item.source.itemId) ?? item.source.itemId;
      item.target.itemId = idMap.get(item.target.itemId) ?? item.target.itemId;
    } else {
      item.x += dx;
      item.y += dy;
    }
    return item;
  });
  const groups = fragment.groups.map((src) => {
    const g = clone(src);
    g.id = groupMap.get(src.id)!;
    if (g.parentId) {
      const p = groupMap.get(g.parentId);
      if (p) g.parentId = p;
      else delete g.parentId;
    }
    return g;
  });
  return { items, groups, assets: clone(fragment.assets) };
}

/** Top-left corner of the fragment's movable items, used to place a paste at the pointer. */
export function fragmentBounds(fragment: Fragment): { x: number; y: number; w: number; h: number } | null {
  const rects = fragment.items.flatMap((i) =>
    i.type === "connector"
      ? []
      : [i.type === "mindmap" ? { x: i.x, y: i.y, w: 0, h: 0 } : { x: i.x, y: i.y, w: i.w, h: i.h }],
  );
  if (rects.length === 0) return null;
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
