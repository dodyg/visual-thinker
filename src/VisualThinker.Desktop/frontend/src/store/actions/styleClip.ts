import { getMeasurer } from "@/canvas/measurer";
import { applyStyleTo, copyStyleOf, type StyleClip } from "@/features/style/copyStyle";
import { useBoardStore } from "../boardStore";
import { useUiStore } from "../uiStore";
import { growShapes } from "./items";

let clip: StyleClip | null = null;

/** The style copied with Ctrl+Alt+C, if any. */
export const getStyleClip = (): StyleClip | null => clip;
export const clearStyleClip = (): void => {
  clip = null;
};

/** Ctrl+Alt+C: remembers the style of the first selected item that has one. Returns false when there is none. */
export function copyStyle(): boolean {
  const { doc } = useBoardStore.getState();
  for (const id of useUiStore.getState().selection) {
    const item = doc.items[id];
    const c = item ? copyStyleOf(item) : null;
    if (c) {
      clip = c;
      return true;
    }
  }
  return false;
}

/** Ctrl+Alt+V: applies the copied style to every selected item of the same kind, as one undo step. Returns how many. */
export function pasteStyle(m = getMeasurer()): number {
  if (!clip) return 0;
  const c = clip;
  const ids = [...useUiStore.getState().selection];
  const { doc } = useBoardStore.getState();
  const targets = ids.filter((id) => {
    const item = doc.items[id];
    return item && !(item.type !== "connector" && item.locked) && copyStyleOf(item)?.kind === c.kind;
  });
  if (targets.length === 0) return 0;
  useBoardStore.getState().apply("Paste style", (d) => {
    for (const id of targets) {
      const item = d.items[id];
      if (item) applyStyleTo(item, c);
    }
    growShapes(d, targets, m);
  });
  return targets.length;
}
