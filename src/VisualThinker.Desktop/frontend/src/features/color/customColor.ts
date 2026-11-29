// Custom colours (P4-01): a picked colour becomes a Soft fill and a Strong stroke/text, like the palette hues.
import { contrastRatio, hexToRgb, rgbToHex } from "./contrast";

export interface Hsl {
  /** 0..360 */
  h: number;
  /** 0..100 */
  s: number;
  /** 0..100 */
  l: number;
}

/** The minimum text contrast the generated Strong shade must reach on its Soft fill. */
export const MIN_CONTRAST = 4.5;
/** How many recent custom colours are kept. */
export const MAX_RECENT = 8;

const HEX6 = /^#?([0-9a-f]{6})$/i;
const HEX3 = /^#?([0-9a-f]{3})$/i;

/** Normalises "abc", "#abc" or "#AABBCC" to "#AABBCC"; null when it is not a hex colour. */
export function parseHex(input: string): string | null {
  const s = input.trim();
  const six = HEX6.exec(s);
  if (six) return `#${six[1]!.toUpperCase()}`;
  const three = HEX3.exec(s);
  if (three) return `#${[...three[1]!].map((c) => c + c).join("")}`.toUpperCase();
  return null;
}

export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: s * 100, l: l * 100 };
}

export function hslToHex({ h, s, l }: Hsl): string {
  const S = Math.min(100, Math.max(0, s)) / 100;
  const L = Math.min(100, Math.max(0, l)) / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) => L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

export interface CustomShades {
  soft: string;
  strong: string;
}

/**
 * Soft: lightness about 95%, saturation x0.6. Strong: the picked hue darkened in 2% lightness steps until it reaches
 * 4.5:1 against Soft (always reachable: black on a 95% fill is far above it).
 */
export function generateShades(hex: string): CustomShades {
  const { h, s } = hexToHsl(hex);
  const soft = hslToHex({ h, s: s * 0.6, l: 95 });
  return { soft, strong: darkenForContrast(hex, soft) };
}

/**
 * `hex` moved (hue and saturation kept, 2% lightness steps) until it reaches 4.5:1 against `background`: darker on a
 * light background, lighter on a dark one (a dark custom fill cannot be read with darker text).
 */
export function darkenForContrast(hex: string, background: string): string {
  const { h, s, l: start } = hexToHsl(hex);
  const lighten = contrastRatio("#000000", background) < contrastRatio("#FFFFFF", background);
  let l = lighten ? Math.max(start, 40) : Math.min(start, 60);
  let out = hslToHex({ h, s, l });
  while (contrastRatio(out, background) < MIN_CONTRAST && l >= 0 && l <= 100) {
    l += lighten ? 2 : -2;
    out = hslToHex({ h, s, l: Math.min(100, Math.max(0, l)) });
    if (l <= 0 || l >= 100) break;
  }
  return out;
}

/** Adds a colour to the front of the recent list: no duplicates, at most 8. */
export function pushRecent(recent: readonly string[], hex: string): string[] {
  const c = parseHex(hex);
  if (!c) return [...recent];
  return [c, ...recent.filter((r) => r.toUpperCase() !== c)].slice(0, MAX_RECENT);
}
