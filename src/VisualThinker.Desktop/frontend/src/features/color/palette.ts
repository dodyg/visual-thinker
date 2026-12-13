import type { Hue, Shade, StickyColor } from "@/model/types";

export type Theme = "light" | "dark";

/**
 * Spec section 8 palette. Decision D1: Tangerine Strong is #A04E0F (was #B85A12, which is 4.11:1 on its Soft fill and
 * fails the 4.5:1 rule).
 */
export const HUE_TABLE: Record<Hue, Record<Shade, string>> = {
  white: { soft: "#FFFFFF", base: "#FFFFFF", strong: "#4B5563" },
  silver: { soft: "#F1F3F6", base: "#C9CED6", strong: "#4B5563" },
  slate: { soft: "#F1F5F9", base: "#8A95A3", strong: "#334155" },
  charcoal: { soft: "#E7E9ED", base: "#667180", strong: "#1F2937" },
  coral: { soft: "#FDE8E6", base: "#F07167", strong: "#B4232F" },
  tangerine: { soft: "#FFEEDD", base: "#F28B30", strong: "#A04E0F" },
  sunflower: { soft: "#FEF6D8", base: "#FACC2E", strong: "#8A6A0C" },
  sage: { soft: "#E6F4EA", base: "#6FCF97", strong: "#237A4B" },
  teal: { soft: "#DFF5F3", base: "#1FAD9F", strong: "#146C66" },
  forest: { soft: "#E1F1EA", base: "#1D8467", strong: "#14563F" },
  olive: { soft: "#F3EEE2", base: "#87734F", strong: "#6B5836" },
  clay: { soft: "#F8E6E4", base: "#B35B5A", strong: "#8A3433" },
  sky: { soft: "#E3F0FD", base: "#2077CD", strong: "#1D5FA8" },
  indigo: { soft: "#E9E8FD", base: "#6363F1", strong: "#3C37A8" },
  lavender: { soft: "#F2E8FC", base: "#8E3BDD", strong: "#6B2FA8" },
  magenta: { soft: "#F8E6FB", base: "#BF30D4", strong: "#8E1A9E" },
  rose: { soft: "#FDE7F1", base: "#D53C56", strong: "#A1182F" },
  cyan: { soft: "#DDF4F9", base: "#1AA3C4", strong: "#0D5F73" },
  lime: { soft: "#F0F8D8", base: "#8BC53F", strong: "#4A6B0D" },
  pink: { soft: "#FFE5F1", base: "#F06EAD", strong: "#A3175F" },
  navy: { soft: "#E3E8F6", base: "#4A6FD0", strong: "#1B2F6B" },
  maroon: { soft: "#F6E3E6", base: "#C43A4E", strong: "#6E1424" },
  brown: { soft: "#F1E7DE", base: "#8B5E3C", strong: "#5E3B1F" },
  gold: { soft: "#FBF0D0", base: "#D4A017", strong: "#7A5A00" },
  mint: { soft: "#E0F7EC", base: "#3EB489", strong: "#1C6B4F" },
  turquoise: { soft: "#DDF6F6", base: "#2EC4C4", strong: "#12696B" },
  peach: { soft: "#FFEBDD", base: "#FFA987", strong: "#A34A22" },
  violet: { soft: "#EEE6FB", base: "#7B4FD6", strong: "#4D2A99" },
  plum: { soft: "#F3E4F0", base: "#B05AA0", strong: "#5E1F53" },
  steel: { soft: "#E6EEF3", base: "#5B88A5", strong: "#2F5870" },
  crimson: { soft: "#FCE4E8", base: "#DC143C", strong: "#9B1030" },
  amber: { soft: "#FFF3D6", base: "#FFB000", strong: "#8A5A00" },
  emerald: { soft: "#DDF7E8", base: "#10B981", strong: "#0B6B4A" },
  ocean: { soft: "#DCEFF8", base: "#0E7CA8", strong: "#0A4A6B" },
  orchid: { soft: "#F7E6F6", base: "#DA70D6", strong: "#8A2F86" },
  ember: { soft: "#FFE9E0", base: "#E8501D", strong: "#9C2E0A" },
};

/** Colours the picker offers, in its grid order (all of them). */
export const HUE_ORDER: readonly Hue[] = [
  "white",
  "silver",
  "slate",
  "charcoal",
  "sky",
  "indigo",
  "lavender",
  "magenta",
  "teal",
  "forest",
  "olive",
  "clay",
  "rose",
  "tangerine",
  "sunflower",
  "coral",
  "sage",
  "cyan",
  "lime",
  "pink",
  "navy",
  "maroon",
  "brown",
  "gold",
  "mint",
  "turquoise",
  "peach",
  "violet",
  "plum",
  "steel",
  "crimson",
  "amber",
  "emerald",
  "ocean",
  "orchid",
  "ember",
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
};

/** Dark theme fills are the Base colour at this opacity over the canvas. */
export const DARK_FILL_ALPHA = 0.22;
