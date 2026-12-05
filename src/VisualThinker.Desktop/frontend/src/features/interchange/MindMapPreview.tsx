import { memo, useMemo } from "react";
import { getMeasurer } from "@/canvas/measurer";
import { useT } from "@/features/i18n/i18n";
import { mapBounds, mapLayout } from "@/features/mindmap/geometry";
import { buildMindMap } from "@/store/actions/importDoc";
import { useUiStore } from "@/store/uiStore";
import { MapEdgesVisual, TopicVisual } from "@/visuals/TopicVisual";
import { countNodes, type OutlineNode } from "./tree";

// Bound layout and DOM work while typing. Include parents before their descendants.
const LIMIT = 120;
function previewTree(tree: OutlineNode) {
  const root: OutlineNode = { text: tree.text, children: [] };
  const queue = [{ source: tree, copy: root }];
  for (let i = 0; i < queue.length && queue.length < LIMIT; i++) {
    const { source, copy } = queue[i]!;
    for (const child of source.children) {
      const node: OutlineNode = { text: child.text, children: [] };
      copy.children.push(node);
      queue.push({ source: child, copy: node });
      if (queue.length === LIMIT) break;
    }
  }
  return root;
}

export const MindMapPreview = memo(function MindMapPreview({ tree }: { tree: OutlineNode }) {
  const t = useT();
  const theme = useUiStore(s => s.theme);
  const count = useMemo(() => countNodes(tree), [tree]);
  const map = useMemo(() => buildMindMap(count > LIMIT ? previewTree(tree) : tree, 0, 0), [tree, count]);
  const measurer = getMeasurer();
  const rects = mapLayout(map, measurer);
  const bounds = mapBounds(map, measurer);
  const width = bounds.w + 16;
  const height = bounds.h + 16;
  return (
    <figure className="min-w-0">
      <figcaption className="text-muted-foreground mb-1 text-sm">
        {count > LIMIT ? t("interchange.partialPreview", { shown: LIMIT, total: count }) : t("interchange.preview")}
      </figcaption>
      <div className="max-h-52 overflow-auto rounded-md border" tabIndex={0} role="region" aria-label={t("interchange.preview")}>
        <svg role="img" aria-label={t("interchange.preview")} viewBox={`${bounds.x - 8} ${bounds.y - 8} ${width} ${height}`}
          className="mx-auto block" style={{ width, minWidth: width * 0.72, maxWidth: "100%", height: "auto" }}>
          <MapEdgesVisual map={map} rects={rects} theme={theme} />
          {[...rects].map(([id, r]) => (
            <g key={id} transform={`translate(${r.x},${r.y})`}>
              <TopicVisual map={map} topicId={id} w={r.w} h={r.h} theme={theme} measurer={measurer} />
            </g>
          ))}
        </svg>
      </div>
    </figure>
  );
});
