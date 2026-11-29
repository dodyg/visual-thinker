import { describe, expect, test } from "vitest";
import type { ColorRef } from "@/model/types";
import { contrastRatio } from "./contrast";
import { generateShades, hexToHsl, hslToHex, MAX_RECENT, MIN_CONTRAST, parseHex, pushRecent } from "./customColor";
import { resolveTextColor } from "./resolve";

describe("parseHex", () => {
  test("accepts 3 and 6 digit forms with or without #", () => {
    expect(parseHex("#abc")).toBe("#AABBCC");
    expect(parseHex("a1b2c3")).toBe("#A1B2C3");
    expect(parseHex("  #00ff7f ")).toBe("#00FF7F");
  });
  test("rejects anything else", () => {
    for (const bad of ["", "#12", "#12345", "#1234567", "#ggg", "red"]) expect(parseHex(bad)).toBeNull();
  });
});

describe("hsl round trip", () => {
  test("known colours", () => {
    expect(hexToHsl("#FF0000")).toMatchObject({ h: 0, s: 100, l: 50 });
    expect(hslToHex({ h: 120, s: 100, l: 50 })).toBe("#00FF00");
    expect(hslToHex({ h: 0, s: 0, l: 100 })).toBe("#FFFFFF");
  });
  test("round trips within one step per channel", () => {
    for (const hex of ["#336699", "#F07167", "#7B78F0", "#101010", "#FEF6D8"]) {
      const back = hslToHex(hexToHsl(hex));
      for (let i = 1; i < 7; i += 2)
        expect(Math.abs(parseInt(back.slice(i, i + 2), 16) - parseInt(hex.slice(i, i + 2), 16))).toBeLessThanOrEqual(1);
    }
  });
});

describe("generateShades", () => {
  test("Strong on Soft is at least 4.5:1 for a sweep of hues, saturations and lightnesses", () => {
    for (let h = 0; h < 360; h += 15)
      for (const s of [0, 25, 50, 75, 100])
        for (const l of [5, 20, 35, 50, 65, 80, 95]) {
          const { soft, strong } = generateShades(hslToHex({ h, s, l }));
          expect(contrastRatio(strong, soft), `${h},${s},${l}`).toBeGreaterThanOrEqual(MIN_CONTRAST);
        }
  });
  test("Soft is light (about 95%) and keeps the hue", () => {
    const { soft } = generateShades("#3366CC");
    const hsl = hexToHsl(soft);
    expect(hsl.l).toBeGreaterThan(93);
    expect(hsl.l).toBeLessThan(97);
    expect(Math.abs(hsl.h - hexToHsl("#3366CC").h)).toBeLessThan(4);
  });
  test("default text on any custom fill reaches 4.5:1 against that fill", () => {
    for (const hex of ["#E91E63", "#FFEEDD", "#101010", "#FFFFFF", "#00FF7F", "#3366CC"]) {
      const { soft } = generateShades(hex);
      for (const fill of [hex, soft] as ColorRef[])
        expect(contrastRatio(resolveTextColor(fill, undefined, "light"), fill)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
  });
});

describe("pushRecent", () => {
  test("puts the newest first, drops duplicates and keeps 8", () => {
    let list: string[] = [];
    for (let i = 0; i < 10; i++) list = pushRecent(list, `#0000${i.toString(16).padStart(2, "0")}`);
    expect(list).toHaveLength(MAX_RECENT);
    expect(list[0]).toBe("#000009");
    expect(pushRecent(list, "#000005")[0]).toBe("#000005");
    expect(pushRecent(list, "#000005").filter((c) => c === "#000005")).toHaveLength(1);
    expect(pushRecent(list, "nonsense")).toEqual(list);
  });
});
