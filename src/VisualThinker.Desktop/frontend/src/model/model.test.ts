import { describe, expect, test } from "vitest";
import { defaultShapeStyle, DEFAULT_SIZES, defaultShapeStyleFor, emptyDocState } from "./defaults";
import { newId } from "./ids";
import { migrate, TooNewError } from "./migrate";
import { deserialize, serialize, stateToDoc } from "./serialize";
import type { BoardDoc } from "./types";
import { validateDoc } from "./validate";

const APP = { name: "VisualThinker", version: "0.1.0" };

function sampleDoc(): BoardDoc {
  return {
    schemaVersion: 1,
    app: APP,
    canvas: { grid: false, minimap: true, zoomControls: false, viewport: { x: 10, y: -20, zoom: 1.5 } },
    exportOptions: {
      scope: "selection",
      scale: 3,
      background: "white",
      theme: "dark",
      padding: 16,
      grid: true,
    },
    exportedTheme: "dark",
    lastStickyColor: "mint",
    items: [
      {
        id: "a",
        type: "shape",
        kind: "diamond",
        x: 1,
        y: 2,
        w: 140,
        h: 100,
        locked: true,
        groupId: "g1",
        style: {
          ...defaultShapeStyle("rose"),
          fill: "#112233",
          text: { size: "XL", align: "left", font: "hand", bold: true, italic: true, color: "teal.strong" },
        },
        label: [{ t: "Hi", b: true, i: true, s: true, href: "https://example.com" }],
        autoGrow: true,
      },
      { id: "s", type: "sticky", x: 0, y: 0, w: 100, h: 100, color: "peach", label: [], font: "hand" },
      { id: "img", type: "image", x: 0, y: 0, w: 50, h: 50, assetId: "as1", opacity: 0.5 },
      { id: "img2", type: "image", x: 0, y: 0, w: 50, h: 50, assetId: "as1" },
      {
        id: "m",
        type: "mindmap",
        x: 0,
        y: 0,
        layout: "down",
        rootId: "r",
        topics: {
          r: { id: "r", parentId: null, order: 0, label: [{ t: "Root" }] },
          c: { id: "c", parentId: "r", order: 1, label: [], color: "sage", collapsed: true },
        },
      },
      {
        id: "k",
        type: "connector",
        groupId: "g1",
        source: { itemId: "a", side: "right" },
        target: { itemId: "m", topicId: "c" },
        routing: "elbow",
        start: "circle",
        end: "diamond",
        stroke: "coral.base",
        strokeWidth: 3,
        strokeStyle: "dashed",
        label: { text: [{ t: "yes" }], t: 0.25 },
      },
    ],
    groups: [{ id: "g1" }, { id: "g2", parentId: "g1" }],
    assets: [{ id: "as1", file: "assets/as1.png", w: 10, h: 20 }],
  };
}

describe("defaults and ids", () => {
  test("default sizes cover every shape kind and text has no fill or stroke", () => {
    expect(Object.keys(DEFAULT_SIZES)).toHaveLength(13);
    expect(DEFAULT_SIZES.rectangle).toEqual({ w: 160, h: 80 });
    expect(defaultShapeStyleFor("text")).toMatchObject({ fill: "none", stroke: "none" });
    expect(defaultShapeStyleFor("rectangle", "sage")).toMatchObject({
      fill: "sage.soft",
      stroke: "sage.strong",
    });
  });
  test("newId is 12 URL-safe characters", () => {
    expect(newId()).toMatch(/^[A-Za-z0-9_-]{12}$/);
  });
  test("emptyDocState has an empty canvas", () => {
    expect(emptyDocState().order).toEqual([]);
  });
});

describe("serialize", () => {
  test("round trip deep-equals", () => {
    const { state } = deserialize(JSON.stringify(sampleDoc()));
    const json = serialize(state, APP);
    expect(stateToDoc(deserialize(json).state, APP)).toEqual(sampleDoc());
  });
  test("a doc without optional fields round-trips without them", () => {
    const doc = { ...sampleDoc(), items: [], groups: [], assets: [] } as Record<string, unknown>;
    delete doc.exportOptions;
    delete doc.exportedTheme;
    delete doc.lastStickyColor;
    const out = stateToDoc(deserialize(JSON.stringify(doc)).state, APP);
    expect(out.exportOptions).toBeUndefined();
    expect(out.exportedTheme).toBeUndefined();
    expect(out.lastStickyColor).toBeUndefined();
  });
  test("stateToDoc skips order entries with no item", () => {
    const s = emptyDocState();
    s.order = ["ghost"];
    expect(stateToDoc(s, APP).items).toEqual([]);
  });
  test("invalid JSON throws", () => {
    expect(() => deserialize("{")).toThrow();
  });
});

describe("migrate", () => {
  test("refuses schemaVersion 99", () => {
    expect(() => migrate({ schemaVersion: 99 })).toThrow(TooNewError);
    try {
      migrate({ schemaVersion: 99 });
    } catch (e) {
      expect((e as TooNewError).found).toBe(99);
    }
  });
  test("treats a missing or invalid version as v0 and upgrades it", () => {
    expect(migrate({}).doc.schemaVersion).toBe(1);
    expect(migrate({ schemaVersion: "x" }).doc.schemaVersion).toBe(1);
    expect(migrate({ schemaVersion: -1 }).doc.schemaVersion).toBe(1);
  });
  test("rejects non-objects", () => {
    expect(() => migrate(null)).toThrow();
    expect(() => migrate([])).toThrow();
    expect(() => migrate("x")).toThrow();
  });
});

describe("validateDoc", () => {
  test("rejects non-objects", () => {
    expect(() => validateDoc(5)).toThrow();
  });
  test("fills defaults for a bare object", () => {
    const { doc } = validateDoc({});
    expect(doc.items).toEqual([]);
    expect(doc.app).toEqual({ name: "unknown", version: "0" });
    expect(doc.canvas.viewport.zoom).toBe(1);
  });
  test("reads app info and ignores bad app", () => {
    expect(validateDoc({ app: { name: 1, version: 2 } }).doc.app).toEqual({ name: "unknown", version: "0" });
    expect(validateDoc({ app: { name: "n", version: "v" } }).doc.app).toEqual({ name: "n", version: "v" });
  });
  test("canvas: clamps zoom and viewport, tolerates a bad viewport", () => {
    const a = validateDoc({ canvas: { viewport: { x: 1e12, y: -1e12, zoom: 99 } } }).doc.canvas;
    expect(a).toEqual({
      grid: true,
      minimap: false,
      zoomControls: true,
      viewport: { x: 1e7, y: -1e7, zoom: 4 },
    });
    expect(validateDoc({ canvas: { viewport: { zoom: 0 } } }).doc.canvas.viewport.zoom).toBe(0.1);
    expect(validateDoc({ canvas: { viewport: 5 } }).doc.canvas.viewport).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(validateDoc({ canvas: { viewport: { zoom: NaN } } }).doc.canvas.viewport.zoom).toBe(1);
  });
  test("export options and top-level enums fall back to defaults when invalid", () => {
    const { doc } = validateDoc({
      exportOptions: { scope: "x", scale: 9, background: "x", theme: "x", padding: 7 },
      exportedTheme: "blue",
      lastStickyColor: "nope",
    });
    expect(doc.exportOptions).toEqual({
      scope: "board",
      scale: 2,
      background: "canvas",
      theme: "light",
      padding: 32,
      grid: false,
    });
    expect(doc.exportedTheme).toBeUndefined();
    expect(doc.lastStickyColor).toBeUndefined();
    expect(validateDoc({ exportOptions: 5 }).doc.exportOptions).toBeUndefined();
    expect(validateDoc({ exportedTheme: "light" }).doc.exportedTheme).toBe("light");
  });
  test("drops unknown item types and non-objects with warnings", () => {
    const r = validateDoc({ items: [5, { type: "alien", id: "x" }, { type: "shape", id: "ok" }] });
    expect(r.doc.items.map((i) => i.id)).toEqual(["ok"]);
    expect(r.warnings).toHaveLength(2);
  });
  test("drops malformed items: image without asset, mindmap without root, connector without ends", () => {
    const r = validateDoc({
      items: [
        { type: "image", id: "i" },
        { type: "mindmap", id: "m1", rootId: "r" },
        { type: "mindmap", id: "m2", rootId: "r", topics: { other: {} } },
        { type: "connector", id: "c1", source: { itemId: "a" } },
        { type: "connector", id: "c2", source: 5, target: { itemId: "a" } },
      ],
    });
    expect(r.doc.items).toEqual([]);
    expect(r.warnings).toHaveLength(5);
  });
  test("drops connectors whose ends reference missing items", () => {
    const r = validateDoc({
      items: [
        { type: "shape", id: "a" },
        { type: "connector", id: "k1", source: { itemId: "a" }, target: { itemId: "gone" } },
        { type: "connector", id: "k2", source: { itemId: "a" }, target: { itemId: "a" } },
        { type: "connector", id: "k3", source: { itemId: "k2" }, target: { itemId: "a" } },
      ],
    });
    expect(r.doc.items.map((i) => i.id)).toEqual(["a", "k2"]);
  });
  test("clamps sizes, positions and opacity", () => {
    const { doc } = validateDoc({
      items: [
        { type: "shape", id: "a", x: 1e9, y: -1e9, w: 1, h: 1e9, style: { opacity: 0 } },
        { type: "shape", id: "b", x: "x", w: "x", style: { opacity: 5 } },
        { type: "image", id: "i", assetId: "z", opacity: 0 },
      ],
    });
    const [a, b, i] = doc.items;
    expect(a).toMatchObject({ x: 1e6, y: -1e6, w: 8, h: 20000, style: { opacity: 0.1 } });
    expect(b).toMatchObject({ x: 0, w: 160, style: { opacity: 1 } });
    expect(i).toMatchObject({ opacity: 0.1 });
  });
  test("replaces missing and duplicate ids", () => {
    const { doc } = validateDoc({
      items: [{ type: "shape", id: "a" }, { type: "shape", id: "a" }, { type: "sticky" }],
    });
    expect(new Set(doc.items.map((i) => i.id)).size).toBe(3);
  });
  test("drops unknown fields", () => {
    const { doc } = validateDoc({
      items: [{ type: "shape", id: "a", evil: 1, style: { bad: 1 } }],
      extra: 1,
    });
    expect(doc).not.toHaveProperty("extra");
    expect(doc.items[0]).not.toHaveProperty("evil");
    expect(doc.items[0]).not.toHaveProperty("style.bad");
  });
  test("bad enums and colors fall back to defaults", () => {
    const { doc } = validateDoc({
      items: [
        {
          type: "shape",
          id: "a",
          kind: "blob",
          label: [{ t: 1 }, 5, { t: "ok" }],
          style: {
            fill: "red",
            stroke: 5,
            strokeWidth: 9,
            strokeStyle: "x",
            cornerRadius: 3,
            shadow: "x",
            text: { color: "x" },
          },
        },
        { type: "sticky", id: "s", color: "x", font: "x", label: "x" },
        {
          type: "connector",
          id: "k",
          source: { itemId: "a", side: "x" },
          target: { itemId: "a" },
          routing: "x",
          start: "x",
          end: "x",
          stroke: "x",
          strokeWidth: 9,
          strokeStyle: "x",
          label: { t: 7 },
        },
      ],
    });
    expect(doc.items[0]).toMatchObject({
      kind: "rectangle",
      label: [{ t: "ok" }],
      style: { fill: "sky.soft", strokeWidth: 2 },
    });
    expect(doc.items[1]).toMatchObject({ color: "butter", font: "inter", label: [] });
    expect(doc.items[2]).toMatchObject({
      routing: "curved",
      end: "arrow",
      stroke: "slate.strong",
      label: { t: 1 },
    });
  });
  test("shape with non-object style and text gets defaults", () => {
    const { doc } = validateDoc({
      items: [
        { type: "shape", id: "a", style: 5 },
        { type: "shape", id: "b", style: { text: 5 } },
      ],
    });
    expect(doc.items[0]).toMatchObject({ style: { text: { size: "M" } } });
    expect(doc.items[1]).toMatchObject({ style: { text: { align: "center" } } });
  });
  test("mindmap topics: bad entries and colors are dropped", () => {
    const { doc } = validateDoc({
      items: [
        {
          type: "mindmap",
          id: "m",
          rootId: "r",
          layout: "x",
          topics: { r: { parentId: 5, order: "x", color: "x" }, bad: 5 },
        },
      ],
    });
    expect(doc.items[0]).toMatchObject({ layout: "balanced", topics: { r: { parentId: null, order: 0 } } });
    expect(Object.keys((doc.items[0] as { topics: object }).topics)).toEqual(["r"]);
  });
  test("groups and assets: malformed entries are dropped", () => {
    const { doc } = validateDoc({
      groups: [5, { id: 1 }, { id: "g" }, { id: "h", parentId: "g" }],
      assets: [5, { id: "a" }, { id: "b", file: "f", w: 0, h: 99999 }],
      items: "x",
    });
    expect(doc.groups).toEqual([{ id: "g" }, { id: "h", parentId: "g" }]);
    expect(doc.assets).toEqual([{ id: "b", file: "f", w: 8, h: 20000 }]);
    expect(doc.items).toEqual([]);
    expect(validateDoc({ groups: "x", assets: "x" }).doc.groups).toEqual([]);
  });
});

test("serialize is canonical: key order never changes the bytes, and a round trip is byte-stable", () => {
  const state = emptyDocState();
  state.items.a = {
    y: 2,
    x: 1,
    type: "shape",
    id: "a",
    kind: "rectangle",
    w: 10,
    h: 10,
    label: [],
    autoGrow: false,
    style: defaultShapeStyle(),
  } as never;
  state.order.push("a");
  const app = { name: "VisualThinker", version: "0.1.0" };
  const first = serialize(state, app);
  const again = serialize(deserialize(first).state, app);
  expect(again).toBe(first);
});

describe("shape fill pattern", () => {
  test("a known pattern survives validation; an unknown one is dropped", () => {
    const base = defaultShapeStyle();
    const doc = (pattern: unknown) => ({
      items: [{ id: "a", type: "shape", kind: "rectangle", x: 0, y: 0, w: 10, h: 10, label: [], autoGrow: false, style: { ...base, pattern } }],
    });
    const styleOf = (pattern: unknown) => {
      const it = validateDoc(doc(pattern)).doc.items[0];
      return it?.type === "shape" ? it.style : undefined;
    };
    expect(styleOf("waves")?.pattern).toBe("waves");
    expect(styleOf("polka")).toBeDefined();
    expect(styleOf("polka")).not.toHaveProperty("pattern");
  });
});

describe("slide plan", () => {
  test("keeps custom presentation settings across saves and rejects invalid frames", () => {
    const frame = { key: "frame:one", title: "Delivery", rect: {x:-400,y:55,w:750,h:450} };
    const slidePlan = { order:[frame.key], hidden:[], frames:[frame], transition:"slow" as const,
      details:[{key:frame.key,notes:"Private",reveal:true,spotlight:true}] };
    expect(deserialize(serialize({...emptyDocState(),slidePlan},APP)).state.slidePlan).toEqual(slidePlan);
    const bad = {frames:[frame,frame,{...frame,key:"overview"},null],transition:"invalid",
      details:[null,{key:frame.key,notes:7,spotlight:"false"}]};
    expect(validateDoc({slidePlan:bad}).doc.slidePlan).toEqual({
      order:[],hidden:[],frames:[frame],details:[{key:frame.key}],
    });
  });
  test("is kept through save and load, and bad input is cleaned up", () => {
    const state = { ...emptyDocState(), slidePlan: { order: ["overview", "item:a"], hidden: ["item:a"] } };
    const back = deserialize(serialize(state, APP));
    expect(back.state.slidePlan).toEqual(state.slidePlan);

    const messy = validateDoc({ slidePlan: { order: ["a", "a", 5, "", "b"], hidden: "nope" } }).doc.slidePlan;
    expect(messy).toEqual({ order: ["a", "b"], hidden: [] });
    expect(validateDoc({ slidePlan: { order: [], hidden: [] } }).doc.slidePlan).toBeUndefined();
    expect(validateDoc({ slidePlan: 7 }).doc.slidePlan).toBeUndefined();
  });
});
