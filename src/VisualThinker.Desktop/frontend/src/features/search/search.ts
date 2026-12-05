import { getMeasurer } from "@/canvas/measurer";
import { absoluteRect, mapLayout } from "@/features/mindmap/geometry";
import { labelBox } from "@/geometry/connectorLabel";
import { layoutInDoc } from "@/geometry/connectorLayout";
import type { DocState, Id, Label } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";

export interface BoardMatch {
  itemId: Id;
  topicId?: Id;
  snippet: string;
  kind: "shape" | "sticky" | "connector" | "topic";
}

export function findMatches(doc: Pick<DocState, "order" | "items">, query: string): BoardMatch[] {
  const needle = query.trim().normalize().toLowerCase();
  const matches: BoardMatch[] = [];
  if (!needle) return matches;

  function add(itemId: Id, kind: BoardMatch["kind"], label?: Label, topicId?: Id) {
    const text = label?.map(run => run.t).join("").normalize();
    if (!text) return;
    const position = text.toLowerCase().indexOf(needle);
    if (position < 0) return;
    const start = Math.max(0, position - 24);
    const end = position + needle.length + 40;
    const snippet = (start ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
    matches.push({ itemId, topicId, kind, snippet });
  }
  for (const itemId of doc.order) {
    const item = doc.items[itemId];
    if (item?.type === "shape" || item?.type === "sticky") add(itemId, item.type, item.label);
    if (item?.type === "connector") add(itemId, item.type, item.label?.text);
    if (item?.type === "mindmap") {
      for (const topic of Object.values(item.topics)) add(itemId, "topic", topic.label, topic.id);
    }
  }
  return matches;
}

export function revealMatch({ itemId, topicId }: BoardMatch) {
  const { doc, apply } = useBoardStore.getState();
  const item = doc.items[itemId];
  if (item?.type === "shape" || item?.type === "sticky") return item;
  if (item?.type === "connector" && item.label) {
    const layout = layoutInDoc(doc, item);
    return layout && labelBox(item.label.text, layout.full, item.label.t, getMeasurer())?.rect;
  }
  if (item?.type !== "mindmap" || !topicId) return;
  const collapsed: Id[] = [];
  let parent = item.topics[topicId]?.parentId;
  while (parent) {
    const topic = item.topics[parent];
    if (topic?.collapsed) collapsed.push(parent);
    parent = topic?.parentId;
  }
  if (collapsed.length) {
    apply("Reveal topic", (draft) => {
      const map = draft.items[itemId];
      if (map?.type === "mindmap") {
        for (const id of collapsed) delete map.topics[id]!.collapsed;
      }
    });
  }
  const map = useBoardStore.getState().doc.items[itemId];
  if (map?.type !== "mindmap") return;
  const rect = mapLayout(map, getMeasurer()).get(topicId);
  return rect && absoluteRect(map, rect);
}
