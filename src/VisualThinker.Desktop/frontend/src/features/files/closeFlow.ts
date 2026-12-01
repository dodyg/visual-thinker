import type { Api } from "@/rpc/api";
import { useUiStore } from "@/store/uiStore";
import type { Autosaver } from "./autosave";
import type { FileCommands } from "./fileCommands";

export interface FlushRequest {
  boardId: string;
  /** "flush": write pending autosave now. "save": save the board to a file (asks for a name when untitled). */
  action: string;
}

/**
 * The host is closing the window (P5-02): do what it asks, then answer with `board.flushed`. `ok` is false when a save
 * was canceled, which keeps the window open.
 */
export async function handleFlushRequested(
  api: Pick<Api["board"], "flushed">,
  commands: Pick<FileCommands, "save">,
  autosaver: Pick<Autosaver, "flush">,
  request: FlushRequest,
): Promise<void> {
  if (request.boardId !== useUiStore.getState().boardId) return; // an old board: the host ignores the answer anyway
  let ok: boolean;
  try {
    await autosaver.flush();
    ok = !useUiStore.getState().dirty;
    if (request.action === "save") {
      await commands.save();
      const ui = useUiStore.getState();
      ok = ui.filePath !== null && !ui.dirty && !ui.saveFailure;
    }
  } catch {
    ok = false;
  }
  await api.flushed({ boardId: request.boardId, ok }).catch(() => undefined);
}
