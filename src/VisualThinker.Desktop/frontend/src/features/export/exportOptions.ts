import type { ExportOptions } from "@/model/types";

/** Largest side the host (and the webview fallback) will render, in pixels. */
export const MAX_SIDE = 16_384;

export const SCALES = [1, 2, 3, 4] as const;
export const PADDINGS = [0, 16, 32, 64] as const;

export function defaultExportOptions(hasSelection: boolean, theme: "light" | "dark"): ExportOptions {
  return {
    scope: hasSelection ? "selection" : "board",
    scale: 2,
    background: "canvas",
    theme,
    padding: 32,
    grid: false,
  };
}

/** Final pixel size of an export: `ceil((w + 2 * padding) * scale)` on each side. */
export function pixelSize(w: number, h: number, scale: number): { width: number; height: number } {
  return { width: Math.ceil(w * scale), height: Math.ceil(h * scale) };
}

export function fitsLimit(size: { width: number; height: number }): boolean {
  return size.width >= 1 && size.height >= 1 && size.width <= MAX_SIDE && size.height <= MAX_SIDE;
}

/** The largest of the offered scales (or a fractional one below 1) whose result fits the limit; null if none does. */
export function largestScaleThatFits(w: number, h: number): number | null {
  const longest = Math.max(w, h);
  if (longest <= 0) return null;
  const max = MAX_SIDE / longest;
  const offered = [...SCALES].reverse().find((s) => s <= max);
  if (offered) return offered;
  return max >= 0.1 ? Math.floor(max * 100) / 100 : null;
}

/** Colour sent to the host with the SVG; the SVG already paints it, the host only clears to it. */
export function hostBackground(background: ExportOptions["background"], canvasHex: string): string {
  if (background === "transparent") return "transparent";
  return background === "white" ? "#FFFFFF" : canvasHex;
}
