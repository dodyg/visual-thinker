import { NEUTRALS, type Theme } from "./palette";

/** A named colour theme. `mode` decides how model colours resolve (light or dark); the rest tints the UI and canvas. */
export interface ThemeDef {
  id: string;
  mode: Theme;
  /** Hue (oklch degrees) and chroma that tint the app chrome. */
  hue: number;
  chroma: number;
  /** Accent used for primary buttons and focus rings. */
  accent: string;
  canvas: string;
  gridDot: string;
  text: string;
}

export const THEMES: readonly ThemeDef[] = [
  { id: "light", mode: "light", hue: 0, chroma: 0, accent: "", canvas: "#FAFAF7", gridDot: "#D9D9D4", text: "#1F2328" },
  { id: "paper", mode: "light", hue: 80, chroma: 0.012, accent: "oklch(0.5 0.1 55)", canvas: "#F6F0E4", gridDot: "#DDD3BF", text: "#3B3226" },
  { id: "sky", mode: "light", hue: 245, chroma: 0.012, accent: "oklch(0.52 0.16 250)", canvas: "#EEF5FC", gridDot: "#C9D9EA", text: "#1D2B3A" },
  { id: "mint", mode: "light", hue: 165, chroma: 0.012, accent: "oklch(0.5 0.11 165)", canvas: "#EDF7F1", gridDot: "#C5DDD0", text: "#1C3028" },
  { id: "rose", mode: "light", hue: 10, chroma: 0.012, accent: "oklch(0.55 0.17 10)", canvas: "#FBEFF1", gridDot: "#EBCDD3", text: "#3A2227" },
  { id: "lavender", mode: "light", hue: 295, chroma: 0.014, accent: "oklch(0.5 0.17 295)", canvas: "#F3EFFB", gridDot: "#D8CEEC", text: "#2A2340" },
  { id: "dark", mode: "dark", hue: 0, chroma: 0, accent: "", canvas: "#1C1D22", gridDot: "#34363D", text: "#E8E8EA" },
  { id: "midnight", mode: "dark", hue: 265, chroma: 0.03, accent: "oklch(0.72 0.14 260)", canvas: "#14182A", gridDot: "#2A3050", text: "#E3E8F7" },
  { id: "nord", mode: "dark", hue: 235, chroma: 0.025, accent: "oklch(0.78 0.08 215)", canvas: "#2E3440", gridDot: "#434C5E", text: "#ECEFF4" },
  { id: "dracula", mode: "dark", hue: 290, chroma: 0.035, accent: "oklch(0.74 0.15 320)", canvas: "#282A36", gridDot: "#44475A", text: "#F8F8F2" },
  { id: "forest", mode: "dark", hue: 155, chroma: 0.025, accent: "oklch(0.74 0.13 155)", canvas: "#16211C", gridDot: "#2B3E34", text: "#E4EFE8" },
  { id: "mocha", mode: "dark", hue: 50, chroma: 0.025, accent: "oklch(0.76 0.1 65)", canvas: "#241C17", gridDot: "#3F332B", text: "#F0E6DC" },
];

export const THEME_IDS: readonly string[] = ["system", ...THEMES.map((t) => t.id)];

export function findTheme(id: string): ThemeDef | undefined {
  return THEMES.find((t) => t.id === id);
}

const VARS = [
  "background", "foreground", "card", "card-foreground", "popover", "popover-foreground", "primary",
  "primary-foreground", "secondary", "secondary-foreground", "muted", "muted-foreground", "accent",
  "accent-foreground", "border", "input", "ring",
] as const;

function chromeVars(t: ThemeDef): Record<(typeof VARS)[number], string> {
  const { hue: h, chroma: c } = t;
  const o = (l: number, k = 1) => `oklch(${l} ${(c * k).toFixed(4)} ${h})`;
  if (t.mode === "light") {
    const primary = t.accent || o(0.205, 0);
    return {
      background: o(0.99, 0.4), foreground: o(0.22, 1.5), card: o(0.998, 0.3), "card-foreground": o(0.22, 1.5),
      popover: o(0.998, 0.3), "popover-foreground": o(0.22, 1.5), primary, "primary-foreground": "oklch(0.985 0 0)",
      secondary: o(0.95, 1), "secondary-foreground": o(0.26, 1.5), muted: o(0.95, 1), "muted-foreground": o(0.47, 1.2),
      accent: o(0.94, 1.2), "accent-foreground": o(0.26, 1.5), border: o(0.89, 1), input: o(0.89, 1), ring: t.accent || o(0.7, 0),
    };
  }
  const primary = t.accent || "oklch(0.922 0 0)";
  return {
    background: o(0.18, 1.2), foreground: o(0.95, 0.3), card: o(0.225, 1.2), "card-foreground": o(0.95, 0.3),
    popover: o(0.225, 1.2), "popover-foreground": o(0.95, 0.3), primary, "primary-foreground": o(0.16, 1),
    secondary: o(0.29, 1.2), "secondary-foreground": o(0.95, 0.3), muted: o(0.29, 1.2), "muted-foreground": o(0.72, 1),
    accent: o(0.3, 1.3), "accent-foreground": o(0.95, 0.3), border: "oklch(1 0 0 / 10%)", input: "oklch(1 0 0 / 15%)",
    ring: t.accent || o(0.56, 0),
  };
}

/** Writes the theme's colours to the page, and into the canvas neutrals that visuals and exports read. */
export function applyThemeColors(t: ThemeDef): void {
  const style = document.documentElement.style;
  if (t.id === "light" || t.id === "dark") {
    for (const v of VARS) style.removeProperty(`--${v}`);
  } else {
    for (const [k, v] of Object.entries(chromeVars(t))) style.setProperty(`--${k}`, v);
  }
  // A theme replaces only the neutrals of its own mode; the other mode keeps its defaults.
  const defaults = { light: THEMES[0]!, dark: THEMES[6]! };
  for (const mode of ["light", "dark"] as const) {
    const src: ThemeDef = mode === t.mode ? t : defaults[mode];
    const target = NEUTRALS[mode] as { canvas: string; gridDot: string; text: string };
    target.canvas = src.canvas;
    target.gridDot = src.gridDot;
    target.text = src.text;
  }
}
