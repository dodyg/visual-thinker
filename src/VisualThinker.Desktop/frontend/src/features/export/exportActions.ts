import { cachedBackground, prepareBackgroundForExport } from "@/features/backgrounds/backgrounds";
import { assetDataUri } from "@/features/files/assets";
import { toast } from "sonner";
import { getMeasurer } from "@/canvas/measurer";
import type { Rect } from "@/geometry/bounds";
import { translate, type StringKey } from "@/features/i18n/i18n";
import type { ExportOptions } from "@/model/types";
import type { Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { defaultExportOptions, fitsLimit, pixelSize } from "./exportOptions";
import { blobToBase64, rasterize } from "./rasterize";
import { toSvg, type SvgResult } from "./toSvg";

const t = (key: StringKey) => translate(useUiStore.getState().language, key);

/** The area of the canvas that is on screen, in flow coordinates. */
export function visibleRect(): Rect | undefined {
  const el = document.getElementById("canvas");
  if (!el) return undefined;
  const { x, y, zoom } = useBoardStore.getState().doc.canvas.viewport;
  return { x: -x / zoom, y: -y / zoom, w: el.clientWidth / zoom, h: el.clientHeight / zoom };
}

/** The board's remembered options, or defaults (selection if there is one, current theme). */
export function currentOptions(): ExportOptions {
  const { doc } = useBoardStore.getState();
  const { selection, theme } = useUiStore.getState();
  const saved = doc.exportOptions;
  if (!saved) return defaultExportOptions(selection.size > 0, theme);
  return saved.scope === "selection" && selection.size === 0 ? { ...saved, scope: "board" } : saved;
}

export function buildSvg(options: ExportOptions): SvgResult | null {
  const { doc } = useBoardStore.getState();
  return toSvg({
    doc,
    options,
    selection: useUiStore.getState().selection,
    viewportRect: visibleRect(),
    measurer: getMeasurer(),
    imageHref: assetDataUri,
    backdropHref: cachedBackground(doc.canvas.background),
  });
}

/** Remembers the options in the board (silently: no undo step, but the board becomes dirty). */
export function rememberOptions(options: ExportOptions): void {
  useBoardStore.getState().applySilent((d) => {
    d.exportOptions = options;
    d.exportedTheme = options.theme;
  });
}

const warn = (api: Api, message: string) =>
  void api.app.log({ level: "warn", message }).catch(() => undefined);

interface Prepared {
  built: SvgResult;
  widthPx: number;
  heightPx: number;
}

function prepare(options: ExportOptions): Prepared | null {
  const built = buildSvg(options);
  if (!built) {
    toast.error(t("export.empty"));
    return null;
  }
  const size = pixelSize(built.width, built.height, options.scale);
  if (!fitsLimit(size)) {
    toast.error(t("export.tooLarge"));
    return null;
  }
  return { built, widthPx: size.width, heightPx: size.height };
}

/**
 * Runs a host export; when the host cannot render, rasterizes in the webview at full scale and sends that PNG instead
 * (spec section 11, step 4).
 */
async function withFallback<R extends { status: string; error: { code: string } | null }>(
  api: Api,
  p: Prepared,
  options: ExportOptions,
  call: (body: { svg: string | null; pngBase64: string | null }) => Promise<R>,
): Promise<R> {
  const first = await call({ svg: p.built.svg, pngBase64: null });
  if (first.status !== "error" || first.error?.code !== "export:render_failed") return first;
  warn(api, "Host PNG rendering failed; using the webview renderer.");
  const blob = await rasterize(p.built.svg, p.built.width, p.built.height, options.scale);
  return call({ svg: null, pngBase64: await blobToBase64(blob) });
}

export async function exportPng(api: Api, options: ExportOptions, suggestedName: string): Promise<boolean> {
  await prepareBackgroundForExport(useBoardStore.getState().doc.canvas.background);
  const p = prepare(options);
  if (!p) return false;
  try {
    const res = await withFallback(api, p, options, (body) =>
      api.exporter.exportPng({
        ...body,
        widthPx: p.widthPx,
        heightPx: p.heightPx,
        scale: options.scale,
        background: p.built.background,
        suggestedName,
      }),
    );
    if (res.status === "ok") {
      toast.success(`${t("export.saved")} ${res.path ?? ""}`.trim());
      return true;
    }
    if (res.status === "error") toast.error(`${t("export.failed")} ${res.error?.message ?? ""}`.trim());
  } catch (e) {
    toast.error(t("export.failed"));
    warn(api, `PNG export failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  return false;
}

/** Saves the board as a standalone SVG file (vector, no rasterising). */
export async function exportSvg(api: Api, options: ExportOptions, suggestedName: string): Promise<boolean> {
  await prepareBackgroundForExport(useBoardStore.getState().doc.canvas.background);
  const built = buildSvg(options);
  if (!built) {
    toast.error(t("export.empty"));
    return false;
  }
  try {
    const res = await api.exporter.exportSvg({ svg: built.svg, suggestedName });
    if (res.status === "ok") {
      toast.success(`${t("export.saved")} ${res.path ?? ""}`.trim());
      return true;
    }
    if (res.status === "error") toast.error(`${t("export.failed")} ${res.error?.message ?? ""}`.trim());
  } catch (e) {
    toast.error(t("export.failed"));
    warn(api, `SVG export failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  return false;
}

/** Copies the SVG source as text, so it pastes into editors and tools that accept SVG markup. */
export async function copySvg(options: ExportOptions): Promise<boolean> {
  await prepareBackgroundForExport(useBoardStore.getState().doc.canvas.background);
  const built = buildSvg(options);
  if (!built) {
    toast.error(t("export.empty"));
    return false;
  }
  try {
    await navigator.clipboard.writeText(built.svg);
    toast.success(t("export.copiedSvg"));
    return true;
  } catch {
    toast.error(t("export.copyFailed"));
    return false;
  }
}

export async function copyPng(api: Api, options: ExportOptions): Promise<boolean> {
  await prepareBackgroundForExport(useBoardStore.getState().doc.canvas.background);
  const p = prepare(options);
  if (!p) return false;
  try {
    const res = await withFallback(api, p, options, (body) =>
      api.exporter.copyPngToClipboard({
        ...body,
        widthPx: p.widthPx,
        heightPx: p.heightPx,
        scale: options.scale,
        background: p.built.background,
      }),
    );
    if (res.status === "ok") {
      toast.success(t("export.copied"));
      return true;
    }
    toast.error(`${t("export.copyFailed")} ${res.error?.message ?? ""}`.trim());
  } catch (e) {
    toast.error(t("export.copyFailed"));
    warn(api, `Copy as PNG failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  return false;
}

export interface ExportCommands {
  /** Ctrl+Shift+C: copies with the board's remembered options, without the dialog. */
  copyNow(): Promise<boolean>;
}
let commands: ExportCommands | null = null;
export const setExportCommands = (c: ExportCommands | null): void => {
  commands = c;
};
export const getExportCommands = (): ExportCommands | null => commands;
