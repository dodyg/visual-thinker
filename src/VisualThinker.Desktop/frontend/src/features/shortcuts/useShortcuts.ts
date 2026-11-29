import { useEffect } from "react";
import { escapeToCanvas } from "./focusRegions";
import { handleKey } from "./keymap";

/** Installs the global keyboard shortcuts. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") escapeToCanvas(e.target);
      if (handleKey(e)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
