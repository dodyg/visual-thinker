import { newId } from "@/model/ids";
import type { DocState, Id, Item } from "@/model/types";
import { useBoardStore } from "../boardStore";

/** The outermost group containing a group id. */
export function topGroupId(doc: DocState, groupId: Id): Id {
  let cur = groupId;
  const seen = new Set<Id>();
  for (;;) {
    const parent = doc.groups[cur]?.parentId;
    if (!parent || seen.has(parent) || !doc.groups[parent]) return cur;
    seen.add(cur);
    cur = parent;
  }
}

/** The outermost group of an item, or null when it is not grouped. */
export function topGroupOf(doc: DocState, itemId: Id): Id | null {
  const g = doc.items[itemId]?.groupId;
  return g && doc.groups[g] ? topGroupId(doc, g) : null;
}

/** All group ids at or below `groupId`, including itself. */
function groupTree(doc: DocState, groupId: Id): Set<Id> {
  const out = new Set<Id>([groupId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const g of Object.values(doc.groups)) {
      if (g.parentId && out.has(g.parentId) && !out.has(g.id)) {
        out.add(g.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Ids of every item in a group, including nested groups. */
export function membersOf(doc: DocState, groupId: Id): Id[] {
  const tree = groupTree(doc, groupId);
  return doc.order.filter((id) => {
    const g = doc.items[id]?.groupId;
    return g !== undefined && tree.has(g);
  });
}

/**
 * Selecting any member selects all members of its top-level group. A group that is "entered" (after a double-click)
 * is not expanded, so its members can be selected one by one.
 */
export function expandSelection(
  doc: DocState,
  selection: ReadonlySet<Id>,
  entered: Id | null = null,
): Set<Id> {
  const out = new Set(selection);
  for (const id of selection) {
    const top = topGroupOf(doc, id);
    if (!top || top === entered) continue;
    for (const m of membersOf(doc, top)) out.add(m);
  }
  return out;
}

/**
 * Ctrl+G: groups the selected items. Items that are already in a group keep it and have their top-level group's
 * parent set to the new group (nested groups); ungrouped items get the new group directly.
 */
export function groupItems(ids: Iterable<Id>): Id | null {
  const list = [...ids];
  if (list.length < 2) return null;
  const gid = newId();
  useBoardStore.getState().apply("Group", (d) => {
    // Work out every item's top-level group BEFORE mutating, so adopting one group does not change the others.
    const tops = new Map<Id, Id | null>();
    for (const id of list) if (d.items[id]) tops.set(id, topGroupOf(d as DocState, id));
    d.groups[gid] = { id: gid };
    const adopted = new Set<Id>();
    for (const [id, top] of tops) {
      if (top) {
        if (!adopted.has(top)) {
          d.groups[top]!.parentId = gid;
          adopted.add(top);
        }
      } else {
        (d.items[id] as Item).groupId = gid;
      }
    }
  });
  return gid;
}

/** Ctrl+Shift+G: removes one level of grouping from the selection's top-level groups. */
export function ungroupItems(ids: Iterable<Id>): void {
  const list = [...ids];
  useBoardStore.getState().apply("Ungroup", (d) => {
    const tops = new Set<Id>();
    for (const id of list) {
      const top = topGroupOf(d as DocState, id);
      if (top) tops.add(top);
    }
    for (const g of tops) {
      const parent = d.groups[g]?.parentId;
      for (const item of Object.values(d.items)) {
        if (item.groupId !== g) continue;
        if (parent) item.groupId = parent;
        else delete item.groupId;
      }
      for (const child of Object.values(d.groups)) {
        if (child.parentId !== g) continue;
        if (parent) child.parentId = parent;
        else delete child.parentId;
      }
      delete d.groups[g];
    }
  });
}
