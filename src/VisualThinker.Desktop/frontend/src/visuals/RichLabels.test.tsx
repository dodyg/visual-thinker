import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import type { Measurer } from "@/geometry/text";
import type { Label, MindMapItem, StickyItem } from "@/model/types";
import { StickyVisual } from "./StickyVisual";
import { TopicVisual } from "./TopicVisual";

const fake: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };

const runs: Label = [{ t: "plain " }, { t: "bold", b: true }, { t: " " }, { t: "go", href: "https://a.io/" }, { t: " old", s: true }];

describe("rich labels draw as styled tspans", () => {
  test("sticky note", () => {
    const item: StickyItem = { id: "n", type: "sticky", x: 0, y: 0, w: 240, h: 160, color: "butter", font: "inter", label: runs };
    const svg = renderToStaticMarkup(<svg><StickyVisual item={item} measurer={fake} /></svg>);
    expect(svg).toContain('font-weight="700"');
    expect(svg).toContain('data-href="https://a.io/"');
    expect(svg).toContain('text-decoration="underline"');
    expect(svg).toContain('text-decoration="line-through"');
  });

  test("topic", () => {
    const map: MindMapItem = {
      id: "m",
      type: "mindmap",
      x: 0,
      y: 0,
      layout: "balanced",
      rootId: "r",
      topics: {
        r: { id: "r", parentId: null, order: 0, label: [{ t: "Hub" }] },
        a: { id: "a", parentId: "r", order: 0, label: runs },
      },
    };
    const svg = renderToStaticMarkup(<svg><TopicVisual map={map} topicId="a" w={240} h={40} theme="light" measurer={fake} /></svg>);
    expect(svg).toContain('font-weight="700"');
    expect(svg).toContain('data-href="https://a.io/"');
    expect(svg).toContain('text-decoration="line-through"');
  });
});
