import { NodeToolbar, Position } from "@xyflow/react";
import { useGestureSettled } from "./useGestureSettled";
import { Choice } from "@/components/Choice";
import { Button } from "@/components/ui/button";
import { HUE_TABLE } from "@/features/color/palette";
import { BRANCH_HUES } from "@/features/mindmap/model";
import { useT } from "@/features/i18n/i18n";
import type { MindMapItem } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { setAllCollapsed, setMapLayout, setTopicColor } from "@/store/actions/mindmap";
import { topicKey, useUiStore } from "@/store/uiStore";

/** Formatting bar above a selected mind map: layout, branch colour of the selected topic, collapse / expand all. */
export function MapToolbar() {
  const t = useT();
  const topic = useUiStore((s) => s.topic);
  const editing = useUiStore((s) => s.editing);
  const settled = useGestureSettled();
  const map = useBoardStore((s) => {
    const item = topic ? s.doc.items[topic.mapId] : undefined;
    return item?.type === "mindmap" ? (item as MindMapItem) : undefined;
  });
  if (!topic || !map || editing || !settled) return null;
  const isRoot = topic.topicId === map.rootId;
  const current = map.topics[topic.topicId]?.color;

  return (
    <NodeToolbar nodeId={topicKey(map.id, map.rootId)} isVisible position={Position.Top} offset={20}>
      <div
        className="bg-background flex w-max max-w-[30rem] flex-wrap items-center gap-x-2 gap-y-1 rounded-md border p-1.5 shadow-md"
        data-testid="map-toolbar"
        role="toolbar"
        aria-label={t("map.toolbar")}
      >
        <Choice
          value={map.layout}
          label={t("map.layout")}
          testId="map-layout"
          onChange={(v) => setMapLayout(map.id, v)}
          options={[
            { value: "balanced", content: "↔", label: t("map.layoutBalanced") },
            { value: "right", content: "→", label: t("map.layoutRight") },
            { value: "down", content: "↓", label: t("map.layoutDown") },
          ]}
        />
        {!isRoot && (
          <div className="flex gap-1" role="group" aria-label={t("map.branchColor")}>
            {BRANCH_HUES.map((hue) => (
              <button
                key={hue}
                type="button"
                className="size-5 rounded-full border"
                style={{
                  background: HUE_TABLE[hue].base,
                  outline: current === hue ? "2px solid currentColor" : undefined,
                }}
                aria-label={hue}
                title={hue}
                data-testid={`branch-${hue}`}
                onClick={() => setTopicColor(map.id, topic.topicId, current === hue ? undefined : hue)}
              />
            ))}
          </div>
        )}
        <Button
          size="sm"
          variant="outline"
          data-testid="collapse-all"
          onClick={() => setAllCollapsed(map.id, true)}
        >
          {t("map.collapseAll")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          data-testid="expand-all"
          onClick={() => setAllCollapsed(map.id, false)}
        >
          {t("map.expandAll")}
        </Button>
      </div>
    </NodeToolbar>
  );
}
