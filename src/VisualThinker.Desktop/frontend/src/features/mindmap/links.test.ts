import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import { layoutInDoc } from "@/geometry/connectorLayout";
import type { Measurer } from "@/geometry/text";
import { emptyDocState } from "@/model/defaults";
import type { ConnectorItem, DocState, MindMapItem } from "@/model/types";
import { validateDoc } from "@/model/validate";
import { addConnector } from "@/store/actions/connectors";
import { removeTopic } from "@/store/actions/mindmap";
import { useBoardStore } from "@/store/boardStore";
import { toFlowEdges } from "@/store/flowAdapter";
import { toggleCollapse } from "./model";

const fake: Measurer = { width: (text, f) => [...text].length * f.sizePx * 0.6 };

const map = (): MindMapItem => ({
  id: "m",
  type: "mindmap",
  x: 400,
  y: 300,
  layout: "right",
  rootId: "r",
  topics: {
    r: { id: "r", parentId: null, order: 0, label: [{ t: "Hub" }] },
    a: { id: "a", parentId: "r", order: 0, label: [{ t: "Alpha" }] },
    b: { id: "b", parentId: "r", order: 1, label: [{ t: "Beta" }] },
    a1: { id: "a1", parentId: "a", order: 0, label: [{ t: "Deep" }] },
  },
});

const link = (): ConnectorItem => ({
  id: "c",
  type: "connector",
  source: { itemId: "m", topicId: "a1" },
  target: { itemId: "m", topicId: "b" },
  routing: "curved",
  start: "none",
  end: "arrow",
  stroke: "slate.strong",
  strokeWidth: 2,
  strokeStyle: "dashed",
});

const docWith = (m: MindMapItem, c: ConnectorItem): DocState => {
  const d = emptyDocState();
  d.items[m.id] = m;
  d.items[c.id] = c;
  d.order.push(m.id, c.id);
  return d;
};

beforeAll(() => setMeasurerForTests(fake));
afterAll(() => setMeasurerForTests(null));

describe("cross-links between topics", () => {
  test("a link lays out between the two topic boxes", () => {
    const layout = layoutInDoc(docWith(map(), link()), link());
    expect(layout).not.toBeNull();
    expect(Number.isFinite(layout!.from.x) && Number.isFinite(layout!.to.y)).toBe(true);
  });

  test("a link joins the two topic nodes; a collapsed-away end joins its visible ancestor", () => {
    const m = map();
    const edges = toFlowEdges(docWith(m, link()), new Set());
    const e = edges.find((x) => x.id === "c")!;
    expect([e.source, e.target]).toEqual(["m:a1", "m:b"]);

    const collapsed = toggleCollapse(m, "a")!;
    const e2 = toFlowEdges(docWith(collapsed, link()), new Set()).find((x) => x.id === "c")!;
    expect(e2.source).toBe("m:a");
  });

  describe("actions", () => {
    beforeEach(() => {
      useBoardStore.setState({ doc: docWith(map(), link()) as never });
    });

    test("addConnector joins two topics, never a topic to itself", () => {
      expect(addConnector({ itemId: "m", topicId: "a" }, { itemId: "m", topicId: "a" })).toBeNull();
      const id = addConnector({ itemId: "m", topicId: "a" }, { itemId: "m", topicId: "b" });
      expect(id).not.toBeNull();
      const made = useBoardStore.getState().doc.items[id!] as ConnectorItem;
      expect(made.strokeStyle).toBe("dashed");
      expect(made.routing).toBe("curved");
      expect(addConnector({ itemId: "m" }, { itemId: "m", topicId: "b" })).toBeNull(); // the map alone is not an end
    });

    test("removing a topic removes the links to it", () => {
      removeTopic("m", "a"); // takes a1 with it
      expect(useBoardStore.getState().doc.items.c).toBeUndefined();
      expect(useBoardStore.getState().doc.order).not.toContain("c");
    });
  });

  test("a link to a topic that no longer exists is dropped on load; a good one is kept", () => {
    const bad = link();
    bad.id = "bad";
    bad.target = { itemId: "m", topicId: "gone" };
    const { doc, warnings } = validateDoc({ items: [map(), link(), bad] });
    const ids = doc.items.filter((i) => i.type === "connector").map((i) => i.id);
    expect(ids).toEqual(["c"]);
    expect(warnings.length).toBeGreaterThan(0);
  });
});
