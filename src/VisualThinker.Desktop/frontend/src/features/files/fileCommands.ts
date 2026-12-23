import { NO_FILTER } from "@/features/filter/filter";
import { toast } from "sonner";
import { deserialize, serialize } from "@/model/serialize";
import { emptyDocState } from "@/model/defaults";
import { APP_VERSION, PRODUCT_NAME } from "@/product";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { translate, type StringKey } from "@/features/i18n/i18n";
import { Autosaver } from "./autosave";
import { setAssets } from "./assets";

/** The board as the host sends it (the generated BoardPayload). */
interface Payload {
  boardId: string;
  path: string | null;
  displayName: string;
  boardJson: string;
  assets: readonly { id: string; pngBase64: string }[];
  readOnlyUntilEdit: boolean;
}

export interface FileCommands {
  /** Loads the window's startup board (or a new untitled one). */
  startup(): Promise<void>;
  newBoard(discardChanges?: boolean): Promise<void>;
  /** File > New: starts a new board, asking first when the current one has unsaved work. */
  requestNew(): Promise<void>;
  open(path?: string): Promise<void>;
  save(): Promise<void>;
  saveAs(): Promise<void>;
  retry(): Promise<void>;
  /** Opens a recovery copy in this window as unsaved work (it is written again by the next autosave). */
  restore(recoveredId: string): Promise<boolean>;
}

const t = (key: StringKey) => translate(useUiStore.getState().language, key);
const errorText = (e: { code: string; message: string } | null) => (e ? `${e.message} (${e.code})` : "");
const APP = { name: PRODUCT_NAME, version: APP_VERSION };

export function createFileCommands(api: Api, autosaver: Autosaver): FileCommands {
  /** Puts a host payload on screen. Returns false (and says why) when the JSON cannot be used. */
  function show(payload: Payload): boolean {
    let state = emptyDocState();
    if (payload.boardJson !== "") {
      try {
        state = deserialize(payload.boardJson).state;
      } catch (e) {
        toast.error(`${t("file.cannotOpen")} ${e instanceof Error ? e.message : String(e)}`);
        return false;
      }
    }
    autosaver.reset();
    setAssets(payload.assets);
    useBoardStore.getState().load(state);
    useUiStore.setState({
      boardId: payload.boardId,
      filePath: payload.path,
      displayName: payload.displayName,
      readOnlyUntilEdit: payload.readOnlyUntilEdit,
      selection: new Set(),
      editing: null,
      enteredGroup: null,
      dirty: false,
      saveFailure: null,
      searchOpen: false,
      filter: NO_FILTER,
      filterOpen: false,
    });
    return true;
  }

  async function replaceWith(
    load: () => Promise<{
      status: string;
      board: Payload | null;
      error: { code: string; message: string } | null;
    }>,
    discardChanges = false,
  ) {
    await autosaver.flush(); // the current board is written (or goes to recovery) before it is replaced
    if (autosaver.dirty && !discardChanges) return false;
    const res = await load();
    if (res.status === "ok" && res.board) {
      // The page shows a board the host has already switched to; if the JSON is unusable the old one stays visible
      // but its host session is gone, so it is treated as a fresh untitled board on the next save.
      return show(res.board);
    } else if (res.status === "error") {
      toast.error(`${t("file.cannotOpen")} ${errorText(res.error)}`);
    }
    return false;
  }

  function snapshot() {
    const { boardId } = useUiStore.getState();
    if (!boardId) return null;
    const { doc, revision } = useBoardStore.getState();
    return { boardId, revision, json: serialize(doc, APP) };
  }

  function write(kind: "save" | "saveAs") {
    const { boardId } = useUiStore.getState();
    return autosaver.writeFile(async () => {
      if (boardId !== useUiStore.getState().boardId) return;
      try {
        await writeSnapshot(kind);
      } catch (error) {
        if (boardId === useUiStore.getState().boardId) {
          const detail = error instanceof Error ? error.message : String(error);
          useUiStore.setState({ saveFailure: { operation: kind, detail } });
        }
      }
    });
  }

  async function writeSnapshot(kind: "save" | "saveAs") {
    const snap = snapshot();
    if (!snap) return;
    const base = { boardId: snap.boardId, revision: snap.revision, boardJson: snap.json };
    const name = useUiStore.getState().displayName;
    const res =
      kind === "save"
        ? await api.board.saveBoard(base)
        : await api.board.saveBoardAs({ ...base, suggestedName: name });
    if (useUiStore.getState().boardId !== snap.boardId) return;
    if (res.status === "ok" && res.path) {
      const displayName = res.path.replace(/^.*[\\/]/, "").replace(/\.board$/i, "");
      useUiStore.setState({ filePath: res.path, displayName, readOnlyUntilEdit: false });
      autosaver.markSaved(snap.revision);
      useUiStore.setState(s => ({
        saveFailure: autosaver.dirty && s.saveFailure ? { operation: "autosave", detail: "" } : null,
      }));
    } else if (res.status === "error") {
      throw new Error(errorText(res.error));
    }
  }

  return {
    startup: async () => { await replaceWith(() => api.board.getStartupBoard({})); },
    // The host starts a fresh untitled session whenever there is no pending startup file.
    newBoard: async (discardChanges) => { await replaceWith(() => api.board.getStartupBoard({}), discardChanges); },
    requestNew: async () => {
      const ui = useUiStore.getState();
      // A titled board is autosaved, so only an untitled one with content (or pending changes) needs asking.
      const hasWork = Object.keys(useBoardStore.getState().doc.items).length > 0;
      if (ui.filePath === null && (ui.dirty || hasWork)) ui.setNewConfirmOpen(true);
      else await replaceWith(() => api.board.getStartupBoard({}));
    },
    open: async (path) => { await replaceWith(() => api.board.openBoard({ path: path ?? null })); },
    save: () => write("save"),
    saveAs: () => write("saveAs"),
    retry: async () => {
      const failure = useUiStore.getState().saveFailure;
      if (!failure) return;
      if (failure.operation === "autosave") await autosaver.flush();
      else await write(failure.operation);
    },
    restore: async (recoveredId) => {
      if (!await replaceWith(() => api.board.restoreRecovered({ boardId: recoveredId }))) return false;
      // Recovered work counts as changed: bump the revision and let autosave write a fresh copy.
      useBoardStore.setState({ revision: 1 });
      autosaver.notifyChange(1);
      await autosaver.flush();
      return !autosaver.dirty;
    },
  };
}

let current: FileCommands | null = null;
/** The window's file commands, for the keyboard shortcuts (which live outside React). */
export const setFileCommands = (c: FileCommands | null): void => {
  current = c;
};
export const getFileCommands = (): FileCommands | null => current;
