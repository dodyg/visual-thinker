import { beforeEach, describe, expect, test } from "vitest";
import { defaultShapeStyle } from "@/model/defaults";
import type { ConnectorItem, ImageItem, ShapeItem, StickyItem } from "@/model/types";
import { applyStyleTo, copyStyleOf } from "./copyStyle";

const shape = (over: Partial<ShapeItem> = {}): ShapeItem => ({
  id: "s", type: "shape", kind: "rectangle", x: 0, y: 0, w: 100, h: 60, style: defaultShapeStyle(), label: [], autoGrow: true, ...over,
});
const sticky = (color: StickyItem["color"], font: StickyItem["font"] = "inter"): StickyItem => ({
  id: "n", type: "sticky", x: 0, y: 0, w: 200, h: 200, color, label: [], font,
});
const connector = (over: Partial<ConnectorItem> = {}): ConnectorItem => ({
  id: "c", type: "connector", source: { itemId: "a" }, target: { itemId: "b" }, routing: "straight", start: "none", end: "arrow",
  stroke: "slate.base", strokeWidth: 2, strokeStyle: "solid", ...over,
});

let a: ShapeItem;
beforeEach(() => {
  a = shape();
  a.style.fill = "coral.soft";
  a.style.stroke = "coral.strong";
  a.style.strokeWidth = 4;
  a.style.shadow = "soft";
  a.style.cornerRadius = 8;
});

describe("copyStyleOf", () => {
  test("shape clips are deep copies", () => {
    const clip = copyStyleOf(a)!;
    a.style.fill = "sky.soft";
    expect(clip).toMatchObject({ kind: "shape", style: { fill: "coral.soft", strokeWidth: 4 } });
  });
  test("stickies keep colour and font; connectors keep the line look but not the ends", () => {
    expect(copyStyleOf(sticky("mint", "hand"))).toEqual({ kind: "sticky", color: "mint", font: "hand" });
    const c = copyStyleOf(connector({ routing: "elbow", end: "triangle", strokeStyle: "dashed" }))!;
    expect(c).toMatchObject({ kind: "connector", routing: "elbow", end: "triangle", strokeStyle: "dashed" });
    expect("source" in c).toBe(false);
  });
  test("images have no style", () => {
    const img: ImageItem = { id: "i", type: "image", x: 0, y: 0, w: 1, h: 1, assetId: "a" };
    expect(copyStyleOf(img)).toBeNull();
  });
});

describe("applyStyleTo", () => {
  test("shape to shape copies the whole style and fixes the kind for corner radius", () => {
    const b = shape({ id: "b" });
    expect(applyStyleTo(b, copyStyleOf(a)!)).toBe(true);
    expect(b.style).toEqual(a.style);
    expect(b.kind).toBe("roundedRectangle");
    a.style.cornerRadius = 0;
    applyStyleTo(b, copyStyleOf(a)!);
    expect(b.kind).toBe("rectangle");
  });
  test("a text-only shape stays without fill and stroke", () => {
    const t = shape({ id: "t", kind: "text" });
    applyStyleTo(t, copyStyleOf(a)!);
    expect([t.style.fill, t.style.stroke]).toEqual(["none", "none"]);
    expect(t.style.shadow).toBe("soft");
  });
  test("kinds must match: a shape's hue never reaches a sticky or a connector", () => {
    const clip = copyStyleOf(a)!;
    const n = sticky("butter");
    const c = connector();
    expect(applyStyleTo(n, clip)).toBe(false);
    expect(applyStyleTo(c, clip)).toBe(false);
    expect(n.color).toBe("butter");
    expect(c.stroke).toBe("slate.base");
  });
  test("sticky to sticky and connector to connector", () => {
    const n = sticky("butter");
    expect(applyStyleTo(n, copyStyleOf(sticky("lilac", "hand"))!)).toBe(true);
    expect([n.color, n.font]).toEqual(["lilac", "hand"]);
    const c = connector();
    expect(applyStyleTo(c, copyStyleOf(connector({ stroke: "coral.base", strokeWidth: 4, routing: "curved" }))!)).toBe(true);
    expect(c).toMatchObject({ stroke: "coral.base", strokeWidth: 4, routing: "curved" });
  });
});
