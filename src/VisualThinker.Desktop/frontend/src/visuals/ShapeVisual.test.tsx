import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { DEFAULT_SIZES, defaultShapeStyleFor } from "@/model/defaults";
import type { ShapeItem, ShapeKind } from "@/model/types";
import type { Measurer } from "@/geometry/text";
import { HUE_TABLE } from "@/features/color/palette";
import { SharedDefs } from "./defs";
import { dashArray, ShapeVisual } from "./ShapeVisual";

const fake: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };

const KINDS = Object.keys(DEFAULT_SIZES) as ShapeKind[];

function item(kind: ShapeKind, over: Partial<ShapeItem> = {}): ShapeItem {
  const { w, h } = DEFAULT_SIZES[kind];
  return {
    id: `i-${kind}`,
    type: "shape",
    kind,
    x: 0,
    y: 0,
    w,
    h,
    style: defaultShapeStyleFor(kind),
    label: [{ t: "Hello world" }],
    autoGrow: false,
    ...over,
  };
}

const render = (i: ShapeItem, theme: "light" | "dark" = "light") =>
  renderToStaticMarkup(<ShapeVisual item={i} theme={theme} measurer={fake} />);

describe("ShapeVisual", () => {
  test.each(KINDS.flatMap((k) => [[k, "light"] as const, [k, "dark"] as const]))(
    "%s renders in the %s theme",
    (kind, theme) => {
      const html = render(item(kind), theme);
      expect(html).toContain("<g");
      expect(html).toContain("<text");
    },
  );

  test("the text colour is the Strong shade of the fill hue", () => {
    expect(render(item("rectangle"))).toContain(`fill="${HUE_TABLE.sky.strong}"`);
  });

  test("stroke styles map to dash arrays", () => {
    expect(dashArray("solid", 2)).toBeUndefined();
    expect(dashArray("dashed", 2)).toBe("6 4");
    expect(dashArray("dashed", 4)).toBe("12 8");
    expect(dashArray("dotted", 2)).toBe("0 4");
    const html = render(
      item("rectangle", { style: { ...defaultShapeStyleFor("rectangle"), strokeStyle: "dotted" } }),
    );
    expect(html).toContain('stroke-linecap="round"');
  });

  test("shadow adds the filter reference; none does not", () => {
    const soft = { ...defaultShapeStyleFor("rectangle"), shadow: "soft" as const };
    expect(render(item("rectangle", { style: soft }))).toContain("url(#vt-shadow-soft)");
    expect(render(item("rectangle"))).not.toContain("filter=");
  });

  test("the text kind draws no path; empty labels and hidden text draw no text", () => {
    expect(render(item("text"))).not.toContain("<path");
    expect(render(item("rectangle", { label: [] }))).not.toContain("<text");
    const hidden = renderToStaticMarkup(
      <ShapeVisual item={item("rectangle")} theme="light" measurer={fake} hideText />,
    );
    expect(hidden).not.toContain("<text");
  });

  test("no stroke draws no outline width; opacity is applied to the group", () => {
    const style = { ...defaultShapeStyleFor("rectangle"), stroke: "none" as const, opacity: 0.5 };
    const html = render(item("rectangle", { style }));
    expect(html).toContain('stroke-width="0"');
    expect(html).toContain('opacity="0.5"');
  });

  test("the label is clipped to the text box", () => {
    expect(render(item("ellipse"))).toContain('clip-path="url(#vt-clip-i-ellipse)"');
  });

  test("shared defs define the shadow filter", () => {
    expect(renderToStaticMarkup(<SharedDefs />)).toContain('id="vt-shadow-soft"');
  });
});
