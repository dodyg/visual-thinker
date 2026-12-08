import { useEffect } from "react";
import { escapeToCanvas } from "./focusRegions";
import { handlePresentationKey } from "@/features/presentation/presentation";
import { useUiStore } from "@/store/uiStore";
import { handleKey } from "./keymap";

/** Installs the global keyboard shortcuts. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // While presenting, only the presentation keys work: nothing on the board can be changed by accident.
      if (useUiStore.getState().presentation) {
        if (handlePresentationKey(e)) e.preventDefault();
        return;
      }
      // Escape in the palette or format bar only hands focus back to the canvas; the selection stays.
      if (e.key === "Escape" && escapeToCanvas(e.target)) {
        e.preventDefault();
        return;
      }
      if (handleKey(e)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
