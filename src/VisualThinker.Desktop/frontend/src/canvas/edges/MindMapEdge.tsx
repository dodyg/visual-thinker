import type { EdgeProps } from "@xyflow/react";
import { memo } from "react";
import { absoluteRect, mapLayout } from "@/features/mindmap/geometry";
import { parseTopicKey, useUiStore } from "@/store/uiStore";
import { useBoardStore } from "@/store/boardStore";
import { MapEdgesVisual } from "@/visuals/TopicVisual";
import type { Rect } from "@/geometry/bounds";
import type { Id } from "@/model/types";
import { getMeasurer } from "../measurer";

/** One branch of a mind map: a tapered curve between two topics, drawn from the document layout (like export). */
export const MindMapEdge = memo(function MindMapEdge({ source, target }: EdgeProps) {
  const from = parseTopicKey(source);
  const to = parseTopicKey(target);
  const map = useBoardStore((s) => {
    const item = from ? s.doc.items[from.mapId] : undefined;
    return item?.type === "mindmap" ? item : undefined;
  });
  const theme = useUiStore((s) => s.theme);
  useUiStore((s) => s.themeRevision); // redraw when a theme changes the canvas neutrals
  if (!from || !to || !map || !map.topics[from.topicId] || !map.topics[to.topicId]) return null;
  const rel = mapLayout(map, getMeasurer());
  const a = rel.get(from.topicId);
  const b = rel.get(to.topicId);
  if (!a || !b) return null;
  // MapEdgesVisual draws every branch among the rects it gets: give it just this parent and child.
  const rects = new Map<Id, Rect>([
    [from.topicId, absoluteRect(map, a)],
    [to.topicId, absoluteRect(map, b)],
  ]);
  return <MapEdgesVisual map={map} rects={rects} theme={theme} />;
});
