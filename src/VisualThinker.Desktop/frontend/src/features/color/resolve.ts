// Principle P-4: the model stores palette references; visuals receive resolved hex values for the current theme.
import type { ColorRef, Hue, Shade } from "@/model/types";
import { contrastRatio, luminance, mix } from "./contrast";
import { darkenForContrast } from "./customColor";
import { DARK_FILL_ALPHA, HUE_TABLE, NEUTRALS, type Theme } from "./palette";

/** Fills darker than this (relative luminance) take white text. */
const DARK_FILL_LUMINANCE = 0.18; // white on this is still 4.5:1

export type ColorRole = "fill" | "stroke" | "text";

const HUE_REF = /^([a-z]+)\.(soft|base|strong)$/;

function parse(ref: ColorRef): { hue: Hue; shade: Shade } | { hex: string } | null {
  if (ref === "none") return null;
  if (ref.startsWith("#")) return { hex: ref.toUpperCase() };
  const m = HUE_REF.exec(ref);
  if (!m || !(m[1]! in HUE_TABLE)) return null;
  return { hue: m[1] as Hue, shade: m[2] as Shade };
}

/**
 * Resolves a colour reference to opaque hex, or null for "none".
 * Light: shade colours as in the palette. Dark: fills are the Base colour at 22% over the canvas (pre-mixed so export
 * needs no alpha), strokes and connectors use Base, text uses the dark text colour for default text and Base for
 * explicit colours. Custom colours: fills are mixed over the dark canvas, other roles are used as is.
 * (Auto-generated Soft/Strong shades for custom colours arrive with P4-02.)
 */
export function resolveColor(ref: ColorRef, theme: Theme, role: ColorRole = "fill"): string | null {
  const p = parse(ref);
  if (!p) return null;
  if (theme === "light") return "hex" in p ? p.hex : HUE_TABLE[p.hue][p.shade];
  const base = "hex" in p ? p.hex : HUE_TABLE[p.hue].base;
  return role === "fill" ? mix(base, NEUTRALS.dark.canvas, DARK_FILL_ALPHA) : base;
}

/** Text colour for a custom fill (P4-01): that colour darkened until it is at least 4.5:1 against the fill itself. */
function customStrong(hex: string): string {
  return darkenForContrast(hex, hex);
}

/**
 * Default text colour for a shape: the Strong shade of the fill's hue in light mode, the dark text colour in dark
 * mode. An explicit text colour wins.
 */
export function resolveTextColor(fill: ColorRef, explicit: ColorRef | undefined, theme: Theme): string {
  if (explicit && explicit !== "none") return resolveColor(explicit, theme, "text") ?? NEUTRALS[theme].text;
  if (theme === "dark") return NEUTRALS.dark.text;
  const p = parse(fill);
  if (!p) return NEUTRALS.light.text;
  const fillHex = "hex" in p ? p.hex : HUE_TABLE[p.hue][p.shade];
  // A dark fill of any kind (Base, Strong, custom) gets light text.
  if (luminance(fillHex) < DARK_FILL_LUMINANCE) return "#FFFFFF";
  // A solid (Base) fill: whichever of the neutral text colour and white reads better on it.
  if (!("hex" in p) && p.shade === "base") {
    return contrastRatio("#FFFFFF", fillHex) > contrastRatio(NEUTRALS.light.text, fillHex)
      ? "#FFFFFF"
      : NEUTRALS.light.text;
  }
  return "hex" in p ? customStrong(p.hex) : HUE_TABLE[p.hue].strong;
}
