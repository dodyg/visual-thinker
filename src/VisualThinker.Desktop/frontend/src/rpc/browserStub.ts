// In-memory stand-in for `@neoastra/client`, used by the browser preview (vite.browser.config.ts) and e2e tests.
// Every command name here must exist in obj/neoastra/neoastra.manifest.json (see browserStub.test.ts).

type Handler = (request: never) => unknown;

interface StubFile {
  json: string;
}

/** State of the fake host: files by path, and the last values the page sent. */
export const stubState = {
  files: new Map<string, StubFile>(),
  recent: [] as { path: string; name: string; lastOpenedUtc: string; exists: boolean }[],
  settings: {
    theme: "system",
    language: "en",
    recentColors: [] as string[],
    lastExportOptionsJson: null as string | null,
    gridByDefault: true,
    minimapByDefault: false,
  },
  boardId: "stub-board-0001",
  currentPath: null as string | null,
  /** Path the next save/open dialog "chooses"; tests set it. */
  nextDialogPath: "C:\\stub\\board.board" as string | null,
  lastTitle: "",
  logs: [] as { level: string; message: string }[],
  links: [] as string[],
  autosaves: [] as { revision: number; target: string }[],
  /** What the fake host received for export / copy; tests read it. */
  exports: [] as { kind: "export" | "copy"; request: Record<string, unknown> }[],
  /** When set, the next export / copy answers with this error code (e.g. "export:render_failed"). */
  exportError: null as string | null,
};

const nameOf = (p: string) => p.replace(/^.*[\\/]/, "").replace(/\.board$/i, "");

function touchRecent(path: string) {
  const entry = { path, name: nameOf(path), lastOpenedUtc: new Date().toISOString(), exists: true };
  stubState.recent = [
    entry,
    ...stubState.recent.filter((r) => r.path.toLowerCase() !== path.toLowerCase()),
  ].slice(0, 10);
}

function payload(path: string | null, json: string) {
  return {
    boardId: stubState.boardId,
    path,
    displayName: path ? nameOf(path) : "Untitled",
    boardJson: json,
    assets: [],
    readOnlyUntilEdit: path !== null,
  };
}

export const stubCommands: Record<string, Handler> = {
  "board.getStartupBoard": () => ({ status: "ok", board: payload(null, ""), error: null }),
  "board.openBoard": ((req: { path: string | null }) => {
    const path = req.path ?? stubState.nextDialogPath;
    if (!path) return { status: "canceled", board: null, error: null };
    const file = stubState.files.get(path);
    if (!file)
      return {
        status: "error",
        board: null,
        error: { code: "board:not_found", message: "The file does not exist." },
      };
    stubState.currentPath = path;
    touchRecent(path);
    return { status: "ok", board: payload(path, file.json), error: null };
  }) as Handler,
  "board.saveBoard": ((req: { boardJson: string }) => {
    const path = stubState.currentPath ?? stubState.nextDialogPath;
    if (!path) return { status: "canceled", path: null, error: null };
    stubState.files.set(path, { json: req.boardJson });
    stubState.currentPath = path;
    touchRecent(path);
    return { status: "ok", path, error: null };
  }) as Handler,
  "board.saveBoardAs": ((req: { boardJson: string }) => {
    const path = stubState.nextDialogPath;
    if (!path) return { status: "canceled", path: null, error: null };
    stubState.files.set(path, { json: req.boardJson });
    stubState.currentPath = path;
    touchRecent(path);
    return { status: "ok", path, error: null };
  }) as Handler,
  "board.autosave": ((req: { revision: number; boardJson: string }) => {
    const target = stubState.currentPath ? "file" : "recovery";
    if (stubState.currentPath) stubState.files.set(stubState.currentPath, { json: req.boardJson });
    stubState.autosaves.push({ revision: req.revision, target });
    return { status: "ok", target, error: null };
  }) as Handler,
  "board.listRecent": () => ({ items: stubState.recent }),
  "board.reportState": ((req: { dirty: boolean; title: string }) => {
    stubState.lastTitle = `${req.dirty ? "• " : ""}${req.title} — VisualThinker`;
    return {};
  }) as Handler,
  "exporter.exportPng": ((req: Record<string, unknown>) => {
    stubState.exports.push({ kind: "export", request: req });
    if (stubState.exportError) {
      const code = stubState.exportError;
      stubState.exportError = null;
      return { status: "error", path: null, error: { code, message: "Export failed." } };
    }
    return { status: "ok", path: "C:/stub/export.png", error: null };
  }) as Handler,
  "exporter.copyPngToClipboard": ((req: Record<string, unknown>) => {
    stubState.exports.push({ kind: "copy", request: req });
    if (stubState.exportError) {
      const code = stubState.exportError;
      stubState.exportError = null;
      return { status: "error", error: { code, message: "Copy failed." } };
    }
    return { status: "ok", error: null };
  }) as Handler,
  "settings.getSettings": () => ({ settings: stubState.settings }),
  "settings.setSettings": ((req: { settings: typeof stubState.settings }) => {
    stubState.settings = req.settings;
    return { settings: stubState.settings };
  }) as Handler,
  "app.log": ((req: { level: string; message: string }) => {
    stubState.logs.push(req);
    return {};
  }) as Handler,
  "app.openLink": ((req: { url: string }) => {
    if (!/^https?:\/\//i.test(req.url)) return { status: "error" };
    stubState.links.push(req.url);
    return { status: "ok" };
  }) as Handler,
};

export async function invoke<TReq, TRes>(command: string, request: TReq): Promise<TRes> {
  const handler = stubCommands[command];
  if (!handler) throw new Error(`browserStub: no handler for "${command}"`);
  return handler(request as never) as TRes;
}

export function invokeChannel(): never {
  throw new Error("browserStub: channels are not supported");
}

export async function subscribe(): Promise<() => void> {
  return () => {};
}

export type NeoRpcCallOptions = Record<string, unknown>;
export type NeoRpcUnsubscribe = () => void;
