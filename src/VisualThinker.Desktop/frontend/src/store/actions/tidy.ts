import { getElk } from "@/features/flowchart/elkWorker";
import { computeTidy, tidyTargets } from "@/features/flowchart/tidy";
import { useBoardStore } from "../boardStore";
import { useUiStore } from "../uiStore";

/** Lays out the selected shapes (or the chart of the one selected shape) in a single undo step. False = nothing to lay out. */
export async function tidyUp(): Promise<boolean> {
  const { doc, apply } = useBoardStore.getState();
  const ui = useUiStore.getState();
  const ids = tidyTargets(doc, ui.selection).filter((id) => {
    const item = doc.items[id];
    return item?.type === "shape" && !item.locked;
  });
  if (ids.length < 2) return false;
  const positions = await computeTidy(getElk(), doc, ids, ui.tidyDirection);
  apply("Tidy up", (d) => {
    for (const [id, p] of Object.entries(positions)) {
      const item = d.items[id];
      if (item?.type === "shape" && !item.locked) {
        item.x = p.x;
        item.y = p.y;
      }
    }
  });
  return true;
}
