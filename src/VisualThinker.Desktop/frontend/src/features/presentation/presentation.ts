// Starting, stepping through and leaving presentation mode.
import { toast } from "sonner";
import { getMeasurer } from "@/canvas/measurer";
import { translate } from "@/features/i18n/i18n";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { buildSlides } from "./slides";

const t = (key: string) => translate(useUiStore.getState().language, key);

function setFullscreen(on: boolean): void {
  // Best effort: the window still presents when the webview refuses (the chrome is hidden either way).
  try {
    if (on && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined);
    if (!on && document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
  } catch {
    /* not available */
  }
}

export const isPresenting = (): boolean => useUiStore.getState().presentation !== null;

/** Starts presenting the board from its first slide. Returns false (with a message) when there is nothing to show. */
export function startPresentation(): boolean {
  const slides = buildSlides(useBoardStore.getState().doc, getMeasurer(), {
    overview: t("present.overview"),
    map: t("present.map"),
    image: t("present.image"),
    item: t("present.item"),
  });
  if (slides.length === 0) {
    toast.info(t("present.empty"));
    return false;
  }
  const ui = useUiStore.getState();
  ui.setCommandPaletteOpen(false);
  ui.setSelection([]);
  ui.setTopic(null);
  ui.setEditing(null);
  ui.setTool("select");
  ui.setPresentation({ slides, index: 0 });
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
  if (next !== p.index) useUiStore.getState().setPresentation({ ...p, index: next });
}

export const nextSlide = (): void => gotoSlide((useUiStore.getState().presentation?.index ?? 0) + 1);
export const previousSlide = (): void => gotoSlide((useUiStore.getState().presentation?.index ?? 0) - 1);

/**
 * Keys while presenting. Returns true when the key was used (the caller prevents its default action); every other key
 * is ignored, so nothing on the board can be edited by accident.
 */
export function handlePresentationKey(e: Pick<KeyboardEvent, "key" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">): boolean {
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
