import { createRoot } from "react-dom/client";
import "./style.css";
import { App } from "./App";
import { fontsReady } from "./fonts";

// Text measurement depends on the bundled fonts, so the canvas renders only after they are loaded.
void fontsReady()
  .catch(() => undefined)
  .then(() => createRoot(document.querySelector("#app")!).render(<App />));

// Test hook for Playwright against the dev server (never present in production builds).
if (import.meta.env.DEV) {
  void Promise.all([
    import("@/store/boardStore"),
    import("@/store/uiStore"),
    import("@/features/export/exportActions"),
  ]).then(([b, u, x]) => {
    (window as unknown as Record<string, unknown>).__vt = {
      board: b.useBoardStore,
      ui: u.useUiStore,
      buildSvg: x.buildSvg,
    };
  });
}
