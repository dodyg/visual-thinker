import { createRoot } from "react-dom/client";
import "./style.css";
import { App } from "./App";

createRoot(document.querySelector("#app")!).render(<App />);

// Test hook for Playwright against the dev server (never present in production builds).
if (import.meta.env.DEV) {
  void Promise.all([import("@/store/boardStore"), import("@/store/uiStore")]).then(([b, u]) => {
    (window as unknown as Record<string, unknown>).__vt = { board: b.useBoardStore, ui: u.useUiStore };
  });
}
