import { useEffect } from "react";
import { applyPreferences, followSystemTheme } from "@/features/settings/preferences";
import type { DocState } from "@/model/types";
import { serialize } from "@/model/serialize";
import { APP_VERSION, PRODUCT_NAME } from "@/product";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { Autosaver } from "./autosave";
import { applyDebugEdits } from "./debugAutomation";
import { handleFlushRequested } from "./closeFlow";
import { createFileCommands, setFileCommands } from "./fileCommands";

/** True when only the viewport differs: panning and zooming never make the board dirty. */
export function viewportOnly(a: DocState, b: DocState): boolean {
  return (
    a.items === b.items &&
    a.order === b.order &&
    a.groups === b.groups &&
    a.assets === b.assets &&
    a.exportOptions === b.exportOptions &&
    a.exportedTheme === b.exportedTheme &&
    a.lastStickyColor === b.lastStickyColor &&
    a.slidePlan === b.slidePlan &&
    a.canvas.grid === b.canvas.grid &&
    a.canvas.minimap === b.canvas.minimap &&
    a.canvas.zoomControls === b.canvas.zoomControls
  );
}

/**
 * Wires the window to the host: loads the startup board, autosaves changes 2 s after the last one, tracks the dirty
 * state, keeps the window title current and registers the file commands for the menu and shortcuts.
 */
export function useAutosave(api: Api): void {
  useEffect(() => {
    const log = (message: string) => void api.app.log({ level: "warn", message }).catch(() => undefined);

    const autosaver = new Autosaver({
      read: () => {
        const { boardId } = useUiStore.getState();
        if (!boardId) return null;
        const { doc, revision } = useBoardStore.getState();
        return { boardId, revision, json: serialize(doc, { name: PRODUCT_NAME, version: APP_VERSION }) };
      },
      send: async (s) => {
        const res = await api.board.autosave({ boardId: s.boardId, revision: s.revision, boardJson: s.json });
        if (res.status !== "ok") throw new Error(res.error?.message ?? res.status);
        return true;
      },
      onDirtyChange: (dirty) => useUiStore.setState(s => ({
        dirty,
        saveFailure: !dirty && (s.saveFailure?.operation === "autosave" ||
          (s.saveFailure?.operation === "save" && s.filePath !== null)) ? null : s.saveFailure,
      })),
      onError: (e) => {
        const detail = e instanceof Error ? e.message : String(e);
        log(`Autosave failed: ${detail}`);
        useUiStore.setState(s => ({
          saveFailure: s.saveFailure && s.saveFailure.operation !== "autosave"
            ? s.saveFailure : { operation: "autosave", detail },
        }));
      },
    });
    const commands = createFileCommands(api, autosaver);
    setFileCommands(commands);

    const unsubscribeBoard = useBoardStore.subscribe((state, prev) => {
      if (state.revision === prev.revision || state.revision === 0) return; // 0 = a board was just loaded
      if (viewportOnly(prev.doc, state.doc)) return;
      if (useUiStore.getState().readOnlyUntilEdit) useUiStore.setState({ readOnlyUntilEdit: false });
      autosaver.notifyChange(state.revision);
    });

    // The window title follows the dirty state and the file name.
    const unsubscribeUi = useUiStore.subscribe((s, prev) => {
      if (!s.boardId) return;
      if (s.boardId === prev.boardId && s.dirty === prev.dirty && s.displayName === prev.displayName) return;
      void api.board
        .reportState({ boardId: s.boardId, dirty: s.dirty, title: s.displayName })
        .catch(() => undefined);
    });

    void (async () => {
      try {
        applyPreferences((await api.settings.getSettings({})).settings);
      } catch {
        // Defaults stay in effect.
      }
      await commands.startup().catch((e: unknown) => log(`Startup failed: ${String(e)}`));
      // Startup timing for the performance gate: the host log timestamps this line, and the script subtracts the process start.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => void api.app.log({ level: "info", message: `perf first-paint ${Math.round(performance.now())} ms after navigation` }).catch(() => undefined)),
      );
      await applyDebugEdits(api).catch((e: unknown) => log(`Debug edits failed: ${String(e)}`));
      try {
        const { items } = await api.board.listRecovered({});
        void api.app.log({ level: "info", message: `recovery offered ${items.length}` }).catch(() => undefined);
        // Only a window that still shows its untouched startup board may offer a recovery (and never over a file).
        if (items.length > 0 && !useUiStore.getState().filePath) useUiStore.getState().setRecovered([...items]);
      } catch {
        // No recovery offer; the copies stay on disk for the next start.
      }
    })();

    // The host asks the page to flush or save before it closes the window.
    let stopFlushListener: (() => void) | null = null;
    let disposed = false;
    void api.board
      .onFlushRequested?.((e) => void handleFlushRequested(api.board, commands, autosaver, e))
      .then((unsubscribe) => {
        if (disposed) unsubscribe();
        else stopFlushListener = unsubscribe;
      })
      .catch(() => undefined);

    // Another launch of the app asked this window to open a file (double-click on a board file).
    let stopOpenListener: (() => void) | null = null;
    void api.board
      .onOpenRequested?.((e) => {
        if (e.path !== useUiStore.getState().filePath) void commands.open(e.path);
      })
      .then((unsubscribe) => {
        if (disposed) unsubscribe();
        else stopOpenListener = unsubscribe;
      })
      .catch(() => undefined);

    const stopSystemTheme = followSystemTheme();

    return () => {
      stopSystemTheme();
      disposed = true;
      stopFlushListener?.();
      stopOpenListener?.();
      unsubscribeBoard();
      unsubscribeUi();
      autosaver.dispose();
      setFileCommands(null);
    };
  }, [api]);
}
