import { describe, expect, test } from "vitest";
import type { ColorRef, Hue } from "@/model/types";
import { contrastRatio, hexToRgb, luminance, mix, rgbToHex } from "./contrast";
import { HUE_ORDER, HUE_TABLE, NEUTRALS } from "./palette";
import { resolveColor, resolveTextColor } from "./resolve";

describe("contrast", () => {
  test("black on white is 21:1 and identical colours are 1:1", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#336699", "#336699")).toBeCloseTo(1, 5);
    expect(luminance("#FFFFFF")).toBeCloseTo(1, 5);
  });

  test("hex conversions and mixing", () => {
    expect(hexToRgb("#0A141E")).toEqual([10, 20, 30]);
    expect(rgbToHex([300, -5, 128])).toBe("#FF0080");
    expect(mix("#FFFFFF", "#000000", 0.5)).toBe("#808080");
    expect(mix("#FF0000", "#0000FF", 1)).toBe("#FF0000");
  });
});

describe("palette", () => {
  test("has 30 offered hues in order, each with three shades", () => {
    expect(HUE_ORDER).toHaveLength(30);
    for (const hue of HUE_ORDER) expect(Object.keys(HUE_TABLE[hue])).toEqual(["soft", "base", "strong"]);
  });

  test("decision D1: Tangerine Strong is #A04E0F", () => {
    expect(HUE_TABLE.tangerine.strong).toBe("#A04E0F");
  });

  test.each(HUE_ORDER)("%s Strong on Soft reaches 4.5:1", (hue) => {
    expect(contrastRatio(HUE_TABLE[hue].strong, HUE_TABLE[hue].soft)).toBeGreaterThanOrEqual(4.5);
  });

  test.each(HUE_ORDER)("%s default text on its dark-theme fill reaches 4.5:1", (hue) => {
    const fill = resolveColor(`${hue}.soft` as ColorRef, "dark", "fill")!;
    expect(contrastRatio(NEUTRALS.dark.text, fill)).toBeGreaterThanOrEqual(4.5);
  });

  test.each(HUE_ORDER)("%s Base stroke on the dark canvas has visible contrast", (hue) => {
    expect(contrastRatio(HUE_TABLE[hue].base, NEUTRALS.dark.canvas)).toBeGreaterThanOrEqual(3);
  });
});

describe("resolveColor", () => {
  test("light theme returns palette hex, custom hex as is, none as null", () => {
    expect(resolveColor("sky.soft", "light")).toBe("#E3F0FD");
    expect(resolveColor("rose.strong", "light", "stroke")).toBe("#A1182F");
    expect(resolveColor("#abcdef", "light")).toBe("#ABCDEF");
    expect(resolveColor("none", "light")).toBeNull();
  });

  test("dark theme: fills are Base at 22% over the canvas; strokes are Base", () => {
    const fill = resolveColor("sky.soft", "dark", "fill");
    expect(fill).toBe(mix(HUE_TABLE.sky.base, NEUTRALS.dark.canvas, 0.22));
    expect(resolveColor("sky.soft", "dark", "stroke")).toBe(HUE_TABLE.sky.base);
    expect(resolveColor("#112233", "dark", "fill")).toBe(mix("#112233", NEUTRALS.dark.canvas, 0.22));
    expect(resolveColor("#112233", "dark", "stroke")).toBe("#112233");
  });

  test("unknown references resolve to null", () => {
    expect(resolveColor("nope.soft" as ColorRef, "light")).toBeNull();
    expect(resolveColor("sky.huge" as ColorRef, "light")).toBeNull();
  });
});

describe("resolveTextColor", () => {
  test("light: Strong of the fill hue; every hue", () => {
    for (const hue of HUE_ORDER as Hue[])
      expect(resolveTextColor(`${hue}.soft`, undefined, "light")).toBe(HUE_TABLE[hue].strong);
  });
  test("light: no fill gives default text, custom fill gives a darker shade", () => {
    expect(resolveTextColor("none", undefined, "light")).toBe(NEUTRALS.light.text);
    const custom = resolveTextColor("#FFEEDD", undefined, "light");
    expect(contrastRatio(custom, "#FFEEDD")).toBeGreaterThanOrEqual(4.5);
  });
  test("dark: default text colour; explicit colours win in both themes", () => {
    expect(resolveTextColor("sky.soft", undefined, "dark")).toBe(NEUTRALS.dark.text);
    expect(resolveTextColor("sky.soft", "rose.strong", "light")).toBe(HUE_TABLE.rose.strong);
    expect(resolveTextColor("sky.soft", "rose.strong", "dark")).toBe(HUE_TABLE.rose.base);
    expect(resolveTextColor("sky.soft", "none", "light")).toBe(HUE_TABLE.sky.strong);
    expect(resolveTextColor("sky.soft", "nope.x" as ColorRef, "light")).toBe(NEUTRALS.light.text);
  });
});
