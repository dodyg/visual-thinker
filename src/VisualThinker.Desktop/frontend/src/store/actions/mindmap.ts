import { translate } from "@/features/i18n/i18n";
import { newId } from "@/model/ids";
import type { Hue, Id, Label, MindMapItem, TopicPattern, TopicShape, TopicText } from "@/model/types";
import { getMeasurer } from "@/canvas/measurer";
import { mapLayout } from "@/features/mindmap/geometry";
import { navigateTopic, selectionAfterRemoval, type ArrowKey } from "@/features/mindmap/keyboard";
import { addChild, addSibling, children, removeBranch, reparent, toggleCollapse } from "@/features/mindmap/model";
import { deleteItems } from "./items";
import { useBoardStore } from "../boardStore";
import { topicKey, useUiStore } from "../uiStore";

const mapOf = (mapId: Id): MindMapItem | null => {
  const item = useBoardStore.getState().doc.items[mapId];
  return item?.type === "mindmap" ? item : null;
};

/**
 * Replaces a map with the result of a pure model operation, as one undo step. The operation gets the current map and
 * returns the new one, or null to refuse (nothing changes). Returns whether it applied.
 */
export function updateMap(mapId: Id, label: string, op: (map: MindMapItem) => MindMapItem | null): boolean {
  const cur = mapOf(mapId);
  if (!cur) return false;
  const next = op(cur);
  if (!next || next === cur) return false;
  useBoardStore.getState().apply(label, (d) => {
    d.items[mapId] = next;
  });
  return true;
}

/** Creates a map with its root "Central topic" centred on (cx, cy) and returns its id and root topic id. */
export function addMindMap(cx: number, cy: number, rootLabel = translate(useUiStore.getState().language, "map.central")): { mapId: Id; rootId: Id } {
  const mapId = newId();
  const rootId = newId();
  const map: MindMapItem = {
    id: mapId,
    type: "mindmap",
    x: Math.round(cx),
    y: Math.round(cy),
    layout: "balanced",
    rootId,
    topics: { [rootId]: { id: rootId, parentId: null, order: 0, label: [{ t: rootLabel }] } },
  };
  useBoardStore.getState().apply("Add mind map", (d) => {
    d.items[mapId] = map;
    d.order.push(mapId);
  });
  return { mapId, rootId };
}

/** Selects a topic (and so its map). */
export function selectTopic(mapId: Id, topicId: Id): void {
  useUiStore.getState().setTopic({ mapId, topicId });
}

/** Selects a topic and opens its text for editing. */
export function editTopic(mapId: Id, topicId: Id): void {
  const ui = useUiStore.getState();
  ui.setTopic({ mapId, topicId });
  ui.startEditing(topicKey(mapId, topicId));
}

export function setTopicLabel(mapId: Id, topicId: Id, label: Label): void {
  updateMap(mapId, "Edit text", (m) => {
    const t = m.topics[topicId];
    return t ? { ...m, topics: { ...m.topics, [topicId]: { ...t, label } } } : null;
  });
}

/** Sets a topic's outline; undefined goes back to the level's default. */
export function setTopicShape(mapId: Id, topicId: Id, shape: TopicShape | undefined): void {
  updateMap(mapId, "Topic shape", (m) => {
    const t = m.topics[topicId];
    if (!t || t.shape === shape) return null;
    const next = { ...t };
    if (shape) next.shape = shape;
    else delete next.shape;
    return { ...m, topics: { ...m.topics, [topicId]: next } };
  });
}

/** Sets a topic's fill pattern; undefined removes it. */
export function setTopicPattern(mapId: Id, topicId: Id, pattern: TopicPattern | undefined): void {
  updateMap(mapId, "Topic pattern", (m) => {
    const t = m.topics[topicId];
    if (!t || t.pattern === pattern) return null;
    const next = { ...t };
    if (pattern) next.pattern = pattern;
    else delete next.pattern;
    return { ...m, topics: { ...m.topics, [topicId]: next } };
  });
}

/** Sets or clears (undefined) a topic's icon. */
export function setTopicIcon(mapId: Id, topicId: Id, icon: string | undefined): void {
  updateMap(mapId, "Topic icon", (m) => {
    const t = m.topics[topicId];
    if (!t) return null;
    const next = { ...t };
    if (icon) next.icon = icon;
    else delete next.icon;
    return { ...m, topics: { ...m.topics, [topicId]: next } };
  });
}

/** Merges style overrides into a topic's text style; a key set to undefined goes back to the level's default. */
export function setTopicText(mapId: Id, topicId: Id, patch: { [K in keyof TopicText]: TopicText[K] | undefined }): void {
  updateMap(mapId, "Text style", (m) => {
    const t = m.topics[topicId];
    if (!t) return null;
    const text: Record<string, unknown> = { ...t.text, ...patch };
    for (const k of Object.keys(text)) if (text[k] === undefined) delete text[k];
    const next = { ...t };
    if (Object.keys(text).length > 0) next.text = text as TopicText;
    else delete next.text;
    return { ...m, topics: { ...m.topics, [topicId]: next } };
  });
}

export function setMapLayout(mapId: Id, layout: MindMapItem["layout"]): void {
  updateMap(mapId, "Mind map layout", (m) => (m.layout === layout ? null : { ...m, layout }));
}

/** Moves a topic with its branch under another topic (last child). False when refused. */
export function moveTopic(mapId: Id, topicId: Id, newParentId: Id): boolean {
  return updateMap(mapId, "Move topic", (m) => {
    const count = Object.values(m.topics).filter((t) => t.parentId === newParentId).length;
    return reparent(m, topicId, newParentId, count);
  });
}

/** Moves a topic with its branch next to `targetId` (same parent), before or after it. False when refused. */
export function moveTopicBeside(mapId: Id, topicId: Id, targetId: Id, where: "before" | "after"): boolean {
  return updateMap(mapId, "Reorder topic", (m) => {
    const parentId = m.topics[targetId]?.parentId;
    if (!parentId) return null; // the root has no siblings
    const others = children(m, parentId).filter((t) => t.id !== topicId);
    const at = others.findIndex((t) => t.id === targetId) + (where === "after" ? 1 : 0);
    return reparent(m, topicId, parentId, at);
  });
}

export function toggleTopicCollapse(mapId: Id, topicId: Id): void {
  updateMap(mapId, "Collapse", (m) => toggleCollapse(m, topicId));
}

/** Collapses every topic that has children (except the root), or expands everything. */
export function setAllCollapsed(mapId: Id, collapsed: boolean): void {
  updateMap(mapId, collapsed ? "Collapse all" : "Expand all", (m) => {
    const topics = { ...m.topics };
    let changed = false;
    for (const t of Object.values(m.topics)) {
      if (t.id === m.rootId) continue;
      const hasKids = Object.values(m.topics).some((c) => c.parentId === t.id);
      if (collapsed && hasKids && !t.collapsed) {
        topics[t.id] = { ...t, collapsed: true };
        changed = true;
      } else if (!collapsed && t.collapsed) {
        const rest = { ...t };
        delete rest.collapsed;
        topics[t.id] = rest;
        changed = true;
      }
    }
    return changed ? { ...m, topics } : null;
  });
}

/** Sets or clears (undefined) a topic's branch colour override. */
export function setTopicColor(mapId: Id, topicId: Id, hue: Hue | undefined): void {
  updateMap(mapId, "Branch colour", (m) => {
    const t = m.topics[topicId];
    if (!t) return null;
    const next = { ...t };
    if (hue) next.color = hue;
    else delete next.color;
    return { ...m, topics: { ...m.topics, [topicId]: next } };
  });
}

/**
 * Adds a topic (child, or sibling below / above; on the root a sibling is a child), selects it and opens it for
 * typing. Structure and typing are one gesture, so one undo step undoes both.
 */
export function addTopicAndEdit(mapId: Id, topicId: Id, kind: "child" | "below" | "above"): Id | null {
  const board = useBoardStore.getState();
  const cur = mapOf(mapId);
  if (!cur) return null;
  const made = kind === "child" ? addChild(cur, topicId) : addSibling(cur, topicId, kind);
  if (!made) return null;
  board.beginGesture();
  board.apply("Add topic", (d) => {
    d.items[mapId] = made[0];
  });
  editTopic(mapId, made[1]);
  return made[1];
}

/** Removes a topic with its branch (undoable) and selects a neighbour; removing the root deletes the map. */
export function removeTopic(mapId: Id, topicId: Id): void {
  const cur = mapOf(mapId);
  if (!cur) return;
  const next = removeBranch(cur, topicId);
  const ui = useUiStore.getState();
  if (!next) {
    deleteItems([mapId]);
    ui.setSelection([]);
    return;
  }
  const after = selectionAfterRemoval(cur, topicId);
  const gone = new Set(Object.keys(cur.topics).filter((id) => !next.topics[id]));
  useBoardStore.getState().apply("Delete", (d) => {
    d.items[mapId] = next;
    // Cross-links to or from a removed topic go with it.
    const dead = new Set<Id>();
    for (const [id, it] of Object.entries(d.items)) {
      if (it.type !== "connector") continue;
      const hit = (e: { itemId: Id; topicId?: Id }) => e.itemId === mapId && e.topicId !== undefined && gone.has(e.topicId);
      if (hit(it.source) || hit(it.target)) dead.add(id);
    }
    for (const id of dead) delete d.items[id];
    if (dead.size > 0) d.order = d.order.filter((id) => !dead.has(id));
  });
  if (after) ui.setTopic({ mapId, topicId: after });
}

/** Moves the topic selection with an arrow key. False when no topic is selected. */
export function navigateSelected(key: ArrowKey): boolean {
  const { topic } = useUiStore.getState();
  const map = topic ? mapOf(topic.mapId) : null;
  if (!topic || !map) return false;
  const to = navigateTopic(map, mapLayout(map, getMeasurer()), topic.topicId, key);
  // Arrows never nudge a map while one of its topics is selected, even when there is nowhere to go.
  if (to) useUiStore.getState().setTopic({ mapId: topic.mapId, topicId: to });
  // Keyboard navigation keeps the format panel away until the selection is changed another way (click, marquee).
  useUiStore.setState({ toolbarHidden: true });
  return true;
}
