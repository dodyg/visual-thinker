import { useEffect } from "react";

let alt = false;

/** True while Alt is held (drags then skip snapping). Position changes carry no event, so we track it globally. */
export function isAltHeld(): boolean {
  return alt;
}

export function setAltHeldForTests(v: boolean): void {
  alt = v;
}

/** Installs the Alt tracker once per canvas. */
export function useModifierTracking(): void {
  useEffect(() => {
    const sync = (e: KeyboardEvent | PointerEvent) => {
      alt = e.altKey;
    };
    const reset = () => {
      alt = false;
    };
    window.addEventListener("keydown", sync);
    window.addEventListener("keyup", sync);
    window.addEventListener("pointermove", sync);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", sync);
      window.removeEventListener("keyup", sync);
      window.removeEventListener("pointermove", sync);
      window.removeEventListener("blur", reset);
      alt = false;
    };
  }, []);
}
