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
    agentAccess: true,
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
  exports: [] as { kind: "export" | "copy" | "svg" | "text" | "pdf"; request: Record<string, unknown> }[],
  /** When set, the next export / copy answers with this error code (e.g. "export:render_failed"). */
  exportError: null as string | null,
  /** Recovery copies the fake host holds (tests can seed them with `window.__vtRecovered` before load). */
  recovered: (
    ((globalThis as { __vtRecovered?: unknown }).__vtRecovered as
      | { boardId: string; displayName: string; savedUtc: string; originalPath: string | null; json: string }[]
      | undefined) ?? []
  ).slice(),
  share: {
    signedIn: false,
    items: [] as { id: string; url: string; title: string; createdUtc: string; expiresUtc: string; protected: boolean }[],
    created: [] as Record<string, unknown>[],
    updated: [] as Record<string, unknown>[],
  },
  /** Images the fake host holds for the open board: asset id to PNG base64. */
  assets: new Map<string, string>(),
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
    assets: [...stubState.assets].map(([id, pngBase64]) => ({ id, w: 0, h: 0, pngBase64 })),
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
  // The real host re-encodes to a clean PNG with Skia; the preview does the same with a canvas.
  "board.importImage": (async (req: { dataBase64: string }) => {
    try {
      const bin = atob(req.dataBase64);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
      const png = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
      let out = "";
      for (let i = 0; i < png.length; i += 0x8000) out += String.fromCharCode(...png.subarray(i, i + 0x8000));
      const id = `img${Math.random().toString(36).slice(2, 10)}`;
      const pngBase64 = btoa(out);
      stubState.assets.set(id, pngBase64);
      return { status: "ok", asset: { id, w: bitmap.width, h: bitmap.height, pngBase64 }, error: null };
    } catch {
      return { status: "error", asset: null, error: { code: "image:invalid", message: "Not an image." } };
    }
  }) as Handler,
  "board.listRecovered": () => ({
    items: stubState.recovered.map(({ boardId, displayName, savedUtc, originalPath }) => ({
      boardId,
      displayName,
      savedUtc,
      originalPath,
    })),
  }),
  "board.restoreRecovered": ((req: { boardId: string }) => {
    const item = stubState.recovered.find((r) => r.boardId === req.boardId);
    if (!item)
      return {
        status: "error",
        board: null,
        error: { code: "board:not_found", message: "That recovery copy no longer exists." },
      };
    stubState.currentPath = item.originalPath;
    return {
      status: "ok",
      board: { ...payload(item.originalPath, item.json), displayName: item.displayName, readOnlyUntilEdit: false },
      error: null,
    };
  }) as Handler,
  "board.discardRecovered": ((req: { boardId: string }) => {
    stubState.recovered = stubState.recovered.filter((r) => r.boardId !== req.boardId);
    return { ok: true };
  }) as Handler,
  "debug.getEdits": (() => ({ shapes: 0, label: "" })) as Handler,
  "board.flushed": (() => ({})) as Handler,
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
  "exporter.exportSvg": ((req: Record<string, unknown>) => {
    stubState.exports.push({ kind: "svg", request: req });
    return { status: "ok", path: "C:/stub/export.svg", error: null };
  }) as Handler,
  "exporter.exportPdf": ((req: Record<string, unknown>) => {
    stubState.exports.push({ kind: "pdf", request: req });
    return { status: "ok", path: "C:/stub/slides.pdf", error: null };
  }) as Handler,
  "exporter.exportText": ((req: Record<string, unknown>) => {
    stubState.exports.push({ kind: "text", request: req });
    return { status: "ok", path: `C:/stub/export.${String(req.extension)}`, error: null };
  }) as Handler,
  "exporter.importText": (() => ({ status: "canceled", fileName: null, text: null, error: null })) as Handler,
  "exporter.copyPngToClipboard": ((req: Record<string, unknown>) => {
    stubState.exports.push({ kind: "copy", request: req });
    if (stubState.exportError) {
      const code = stubState.exportError;
      stubState.exportError = null;
      return { status: "error", error: { code, message: "Copy failed." } };
    }
    return { status: "ok", error: null };
  }) as Handler,
  // Sharing: any email and any 8-digit code sign in; links are kept in memory.
  "share.getStatus": () => ({ configured: true, signedIn: stubState.share.signedIn }),
  "share.startSignIn": () => ({ status: "ok", error: null }),
  "share.verifySignIn": ((req: { code: string }) => {
    if (req.code.replace(/\D/g, "").length !== 8)
      return { status: "error", error: { code: "share:invalid_code", message: "Wrong code." } };
    stubState.share.signedIn = true;
    return { status: "ok", error: null };
  }) as Handler,
  "share.signOut": () => {
    stubState.share.signedIn = false;
    return { status: "ok", error: null };
  },
  "share.createShare": ((req: { html: string; expiresIn: string; title: string | null; password: string | null }) => {
    const id = Math.random().toString(36).slice(2, 12).padEnd(22, "x");
    const days = Number.parseInt(req.expiresIn, 10);
    const share = {
      id,
      url: `https://share.example.com/s/${id}`,
      title: req.title ?? "",
      createdUtc: new Date().toISOString(),
      expiresUtc: new Date(Date.now() + days * 86_400_000).toISOString(),
      protected: !!req.password,
    };
    stubState.share.items.unshift(share);
    stubState.share.created.push(req);
    return { status: "ok", share, error: null };
  }) as Handler,
  "share.listShares": () => ({ status: "ok", shares: stubState.share.items, error: null }),
  "share.updateShare": ((req: { id: string; html: string; title: string | null }) => {
    stubState.share.updated.push(req);
    return { status: "ok", error: null };
  }) as Handler,
  "share.deleteShare": ((req: { id: string }) => {
    stubState.share.items = stubState.share.items.filter((i) => i.id !== req.id);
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
  "agent.ready": (() => ({})) as Handler,
  "agent.respond": (() => ({})) as Handler,
  "app.exit": (() => ({})) as Handler,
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
