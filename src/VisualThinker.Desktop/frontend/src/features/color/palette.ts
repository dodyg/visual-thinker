import type { Hue, Shade, StickyColor } from "@/model/types";

export type Theme = "light" | "dark";

/**
 * Spec section 8 palette. Decision D1: Tangerine Strong is #A04E0F (was #B85A12, which is 4.11:1 on its Soft fill and
 * fails the 4.5:1 rule).
 */
export const HUE_TABLE: Record<Hue, Record<Shade, string>> = {
  slate: { soft: "#F1F5F9", base: "#94A3B8", strong: "#334155" },
  coral: { soft: "#FDE8E6", base: "#F07167", strong: "#B4232F" },
  tangerine: { soft: "#FFEEDD", base: "#F79A4D", strong: "#A04E0F" },
  sunflower: { soft: "#FEF6D8", base: "#F2C94C", strong: "#8A6A0C" },
  sage: { soft: "#E6F4EA", base: "#6FCF97", strong: "#237A4B" },
  teal: { soft: "#DFF5F3", base: "#3CBFB4", strong: "#146C66" },
  sky: { soft: "#E3F0FD", base: "#5AA6F0", strong: "#1D5FA8" },
  indigo: { soft: "#E9E8FD", base: "#7B78F0", strong: "#3C37A8" },
  lavender: { soft: "#F2E8FC", base: "#B07CE8", strong: "#6B2FA8" },
  rose: { soft: "#FDE7F1", base: "#EC79AE", strong: "#A12866" },
};

/** Hue order used by the colour picker and by mind map branches (branches skip slate). */
export const HUE_ORDER: readonly Hue[] = [
  "slate",
  "coral",
  "tangerine",
  "sunflower",
  "sage",
  "teal",
  "sky",
  "indigo",
  "lavender",
  "rose",
];

export const STICKY_TABLE: Record<StickyColor, string> = {
  butter: "#FFF1A8",
  peach: "#FFD3B0",
  blush: "#FFCCD8",
  lilac: "#E5D4FF",
  sky: "#CFE6FF",
  mint: "#C9F2DC",
  pistachio: "#E0EBC4",
  paper: "#F2F0EB",
};

export const STICKY_TEXT = "#2B2B2B";

export const NEUTRALS = {
  light: { canvas: "#FAFAF7", gridDot: "#D9D9D4", text: "#1F2328" },
  dark: { canvas: "#1C1D22", gridDot: "#34363D", text: "#E8E8EA" },
} as const;

/** Dark theme fills are the Base colour at this opacity over the canvas. */
export const DARK_FILL_ALPHA = 0.22;
