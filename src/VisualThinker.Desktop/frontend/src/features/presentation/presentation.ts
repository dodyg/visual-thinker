// Starting, stepping through and leaving presentation mode.
import { toast } from "sonner";
import { buildDeck, slideList } from "./deck";
import { translate } from "@/features/i18n/i18n";
import type { DocState } from "@/model/types";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import type { PlannedSlide } from "./slides";

const t = (key: string) => translate(useUiStore.getState().language, key);

function setFullscreen(on: boolean): void {
  // Best effort: the window still presents when the webview refuses (the chrome is hidden either way).
  try {
    if (on && !document.fullscreenElement)
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    if (!on && document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
  } catch {
    /* not available */
  }
}

export const isPresenting = (): boolean => useUiStore.getState().presentation !== null;

/** The board reduced to the selected items (and the connectors between two of them). */
function selectedPart(): Pick<DocState, "items" | "order"> {
  const { doc } = useBoardStore.getState();
  const chosen = useUiStore.getState().selection;
  const keep = (id: string) => {
    const item = doc.items[id];
    if (!item) return false;
    return item.type === "connector"
      ? chosen.has(id) || (chosen.has(item.source.itemId) && chosen.has(item.target.itemId))
      : chosen.has(id);
  };
  const order = doc.order.filter(keep);
  return { order, items: Object.fromEntries(order.map((id) => [id, doc.items[id]!])) };
}

/** Every slide the board gives, in the order its saved plan chooses, with the ones the plan leaves out marked. */
export function plannedSlides(): PlannedSlide[] {
  const { doc } = useBoardStore.getState();
  return slideList(doc);
}

/**
 * Starts presenting: the whole board in its planned order (hidden slides skipped), or only what is selected. It opens
 * on the slide named by `fromKey` when that is among the slides shown. Returns false (with a message) when there is
 * nothing to show.
 */
export function startPresentation(selectionOnly = false, fromKey?: string): boolean {
  if (selectionOnly && useUiStore.getState().selection.size === 0) {
    toast.info(t("present.noSelection"));
    return false;
  }
  const { doc } = useBoardStore.getState();
  const { slides, picture, duration } = buildDeck(
    selectionOnly ? { ...doc, ...selectedPart() } : doc,
    selectionOnly,
  );
  if (!slides.length || !picture) {
    toast.info(t(!doc.order.length ? "present.empty" : "present.allHidden"));
    return false;
  }
  const ui = useUiStore.getState();
  ui.setCommandPaletteOpen(false);
  ui.setSelection([]);
  ui.setTopic(null);
  ui.setEditing(null);
  ui.setTool("select");
  const index = Math.max(
    0,
    slides.findIndex((s) => s.key === fromKey),
  );
  ui.setPresentation({ slides, index, picture, duration, step: 0 });
  setFullscreen(true);
  return true;
}

export function stopPresentation(): void {
  useUiStore.getState().setPresentation(null);
  setFullscreen(false);
}

/** Shows slide `index` (clamped to the first and last). */
export function gotoSlide(index: number): void {
  const p = useUiStore.getState().presentation;
  if (!p) return;
  const next = Math.max(0, Math.min(p.slides.length - 1, index));
  if (next !== p.index || p.step) useUiStore.getState().setPresentation({ ...p, index: next, step: 0 });
}

function advance(direction: 1 | -1) {
  const ui = useUiStore.getState();
  const p = ui.presentation;
  if (!p) return;
  const step = (p.step ?? 0) + direction;
  if (step >= 0 && step < (p.slides[p.index]?.steps?.length ?? 1)) ui.setPresentation({ ...p, step });
  else if (direction === -1 && p.index > 0) {
    const index = p.index - 1;
    ui.setPresentation({ ...p, index, step: (p.slides[index]?.steps?.length ?? 1) - 1 });
  } else if (direction === 1 && p.index + 1 < p.slides.length) gotoSlide(p.index + 1);
}
export const nextSlide = () => advance(1);
export const previousSlide = () => advance(-1);

/**
 * Keys while presenting. Returns true when the key was used (the caller prevents its default action); every other key
 * is ignored, so nothing on the board can be edited by accident.
 */
export function handlePresentationKey(
  e: Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">,
): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  switch (e.key) {
    case "ArrowRight":
    case "ArrowDown":
    case "PageDown":
    case "Enter":
    case "n":
      nextSlide();
      return true;
    case " ":
      if (e.shiftKey) previousSlide();
      else nextSlide();
      return true;
    case "ArrowLeft":
    case "ArrowUp":
    case "PageUp":
    case "Backspace":
    case "p":
      previousSlide();
      return true;
    case "Home":
      gotoSlide(0);
      return true;
    case "End":
      gotoSlide(Number.MAX_SAFE_INTEGER);
      return true;
    case "Escape":
      stopPresentation();
      return true;
    default:
      return false;
  }
}
