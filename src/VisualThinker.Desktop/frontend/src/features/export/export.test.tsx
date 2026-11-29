import { act, cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { itemBounds, unionRects } from "@/geometry/bounds";
import type { Measurer } from "@/geometry/text";
import { emptyDocState, DEFAULT_SIZES, defaultShapeStyleFor } from "@/model/defaults";
import type { DocState, ShapeItem } from "@/model/types";
import { ApiContext, type Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { setMeasurerForTests } from "@/canvas/measurer";
import { ExportDialog } from "./ExportDialog";
import { exportPng, exportSvg } from "./exportActions";
import { defaultExportOptions, fitsLimit, largestScaleThatFits, MAX_SIDE, pixelSize } from "./exportOptions";
import { toSvg } from "./toSvg";

const measurer: Measurer = { width: (t, f) => [...t].length * f.sizePx * 0.6 };

function shape(id: string, x: number, y: number, over: Partial<ShapeItem> = {}): ShapeItem {
  return {
    id,
    type: "shape",
    kind: "rectangle",
    x,
    y,
    ...DEFAULT_SIZES.rectangle,
    style: defaultShapeStyleFor("rectangle"),
    label: [{ t: "Hi" }],
    autoGrow: false,
    ...over,
  };
}

function docWith(...items: ShapeItem[]): DocState {
  const d = emptyDocState();
  for (const i of items) {
    d.items[i.id] = i;
    d.order.push(i.id);
  }
  return d;
}

const opts = (over = {}) => ({ ...defaultExportOptions(false, "light"), ...over });

test("bounds include half the stroke and the shadow reach", () => {
  const plain = shape("a", 10, 20);
  expect(itemBounds(plain)).toEqual({ x: 9, y: 19, w: 162, h: 82 }); // stroke 2 -> 1 px each side
  const shadowed = shape("b", 10, 20, { style: { ...plain.style, shadow: "soft" } });
  expect(itemBounds(shadowed)).toEqual({ x: 2, y: 12, w: 176, h: 96 });
  expect(
    unionRects([
      { x: 0, y: 0, w: 10, h: 10 },
      { x: 20, y: 5, w: 10, h: 10 },
    ]),
  ).toEqual({ x: 0, y: 0, w: 30, h: 15 });
  expect(unionRects([])).toBeNull();
});

test("pixel size is ceil of the scaled size and is capped at 16,384", () => {
  expect(pixelSize(100.2, 50, 2)).toEqual({ width: 201, height: 100 });
  expect(fitsLimit({ width: MAX_SIDE, height: 1 })).toBe(true);
  expect(fitsLimit({ width: MAX_SIDE + 1, height: 1 })).toBe(false);
  expect(largestScaleThatFits(5000, 100)).toBe(3);
  expect(largestScaleThatFits(20_000, 100)).toBe(0.81);
  expect(largestScaleThatFits(0, 0)).toBeNull();
});

test("toSvg frames the board with padding, paints the canvas colour and draws every item in z-order", () => {
  const doc = docWith(shape("a", 0, 0), shape("b", 300, 100));
  const r = toSvg({ doc, options: opts(), selection: new Set(), measurer })!;
  // union (-1,-1)-(461,181) padded by 32 -> whole numbers
  expect(r.width).toBe(Math.ceil(461 + 32) - Math.floor(-1 - 32));
  expect(r.svg).toContain(`viewBox="-33 -33 ${r.width} ${r.height}"`);
  expect(r.svg).toContain('fill="#FAFAF7"');
  expect(r.background).toBe("#FAFAF7");
  expect(r.svg.indexOf("translate(0,0)")).toBeLessThan(r.svg.indexOf("translate(300,100)"));
  expect(r.svg).not.toContain("var(--");
});

test("every shadowed item gets its own filter id (Svg.Skia mixes up same-sized items sharing one)", () => {
  const soft = (id: string, x: number) =>
    shape(id, x, 0, { style: { ...shape(id, 0, 0).style, shadow: "soft" } });
  const r = toSvg({
    doc: docWith(soft("a", 0), soft("b", 300), shape("c", 600, 0)),
    options: opts(),
    selection: new Set(),
    measurer,
  })!;
  expect(r.svg).toContain('<filter id="vt-shadow-a"');
  expect(r.svg).toContain('<filter id="vt-shadow-b"');
  expect(r.svg).not.toContain("vt-shadow-c");
  expect(r.svg).toContain('filter="url(#vt-shadow-a)"');
  expect(r.svg).toContain('filter="url(#vt-shadow-b)"');
  expect(r.svg).not.toContain("vt-shadow-soft");
});

test("toSvg honours scope, background, theme and grid", () => {
  const doc = docWith(shape("a", 0, 0), shape("b", 300, 100));
  const sel = toSvg({ doc, options: opts({ scope: "selection" }), selection: new Set(["b"]), measurer })!;
  expect(sel.svg).toContain("translate(300,100)");
  expect(sel.svg).not.toContain("translate(0,0)");

  const transparent = toSvg({
    doc,
    options: opts({ background: "transparent" }),
    selection: new Set(),
    measurer,
  })!;
  expect(transparent.background).toBe("transparent");
  expect(transparent.svg).not.toContain("#FAFAF7");

  const dark = toSvg({ doc, options: opts({ theme: "dark" }), selection: new Set(), measurer })!;
  expect(dark.svg).toContain("#1C1D22");

  const grid = toSvg({ doc, options: opts({ grid: true }), selection: new Set(), measurer })!;
  expect(grid.svg).toContain("url(#vt-export-grid)");

  const visible = toSvg({
    doc,
    options: opts({ scope: "visible", padding: 0 }),
    selection: new Set(),
    viewportRect: { x: 250, y: 50, w: 400, h: 300 },
    measurer,
  })!;
  expect(visible.svg).toContain("translate(300,100)");
  expect(visible.svg).not.toContain("translate(0,0)");
  expect([visible.width, visible.height]).toEqual([400, 300]);
});

test("toSvg returns null for an empty scope", () => {
  expect(toSvg({ doc: emptyDocState(), options: opts(), selection: new Set(), measurer })).toBeNull();
  expect(
    toSvg({
      doc: docWith(shape("a", 0, 0)),
      options: opts({ scope: "selection" }),
      selection: new Set(),
      measurer,
    }),
  ).toBeNull();
});

// ---- the export pipeline against a fake host --------------------------------------------------------------------

interface Call {
  svg: string | null;
  pngBase64: string | null;
  widthPx: number;
}

function fakeApi(responses: { status: string; code?: string }[], calls: Call[], logs: string[]): Api {
  let n = 0;
  return {
    exporter: {
      exportPng: (r: Call) => {
        calls.push(r);
        const x = responses[Math.min(n++, responses.length - 1)]!;
        return Promise.resolve({
          status: x.status,
          path: x.status === "ok" ? "C:/x/out.png" : null,
          error: x.code ? { code: x.code, message: "nope" } : null,
        });
      },
      copyPngToClipboard: () => Promise.resolve({ status: "ok", error: null }),
    },
    app: {
      log: (r: { message: string }) => {
        logs.push(r.message);
        return Promise.resolve({});
      },
    },
    board: {},
    settings: {},
  } as unknown as Api;
}

class FakeImage {
  decoding = "";
  set src(_: string) {}
  decode() {
    return Promise.resolve();
  }
}

beforeEach(() => {
  setMeasurerForTests(measurer);
  useBoardStore.getState().load(docWith(shape("a", 0, 0)));
  useUiStore.setState({ selection: new Set(), exportOpen: false, theme: "light", displayName: "My board" });
  // jsdom cannot decode images or draw: the webview rasterizer is replaced by stubs producing 4 bytes of "PNG".
  vi.stubGlobal("Image", FakeImage);
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {} })) as never;
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
    cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));
  };
  URL.createObjectURL = () => "blob:stub";
  URL.revokeObjectURL = () => {};
});
afterEach(() => {
  cleanup();
  setMeasurerForTests(null);
  vi.unstubAllGlobals();
});

test("exportPng sends the SVG, the final pixel size and the suggested name to the host", async () => {
  const calls: Call[] = [];
  const ok = await exportPng(fakeApi([{ status: "ok" }], calls, []), opts(), "My board");
  expect(ok).toBe(true);
  expect(calls).toHaveLength(1);
  expect(calls[0]!.svg).toContain("<svg");
  expect(calls[0]!.pngBase64).toBeNull();
  expect(calls[0]!.widthPx).toBeGreaterThan(0);
});

test("exportSvg sends the standalone SVG and the suggested name to the host", async () => {
  const sent: Record<string, unknown>[] = [];
  const api = {
    exporter: {
      exportSvg: (r: Record<string, unknown>) => {
        sent.push(r);
        return Promise.resolve({ status: "ok", path: "C:/x.svg", error: null });
      },
    },
    app: { log: () => Promise.resolve() },
  } as unknown as Api;
  expect(await exportSvg(api, opts(), "My board")).toBe(true);
  expect(sent[0]!.suggestedName).toBe("My board");
  expect(String(sent[0]!.svg)).toContain('xmlns="http://www.w3.org/2000/svg"');
});

test("when the host cannot render, the webview renders at full scale, the PNG is sent and a warning is logged", async () => {
  const calls: Call[] = [];
  const logs: string[] = [];
  const api = fakeApi([{ status: "error", code: "export:render_failed" }, { status: "ok" }], calls, logs);
  expect(await exportPng(api, opts(), "x")).toBe(true);
  expect(calls).toHaveLength(2);
  expect(calls[1]!.svg).toBeNull();
  expect(calls[1]!.pngBase64).toBe("iVBORw=="); // the 4 stub bytes
  expect(logs.some((m) => m.includes("Host PNG rendering failed"))).toBe(true);
});

test("a too-large result is refused before anything is sent", async () => {
  useBoardStore.getState().load(docWith(shape("a", 0, 0, { w: 9000, h: 100 })));
  const calls: Call[] = [];
  expect(await exportPng(fakeApi([{ status: "ok" }], calls, []), opts({ scale: 2 }), "x")).toBe(false);
  expect(calls).toHaveLength(0);
});

test("the dialog shows the pixel size, disables Export when too large and suggests a scale", async () => {
  render(
    <ApiContext.Provider value={fakeApi([{ status: "ok" }], [], [])}>
      <ExportDialog />
    </ApiContext.Provider>,
  );
  act(() => useUiStore.getState().setExportOpen(true));
  await waitFor(() => expect(screen.getByTestId("export-size").textContent).toMatch(/\d+ × \d+ px/));
  expect((screen.getByTestId("export-save") as HTMLButtonElement).disabled).toBe(false);

  act(() =>
    useBoardStore.getState().apply("big", (d) => {
      const item = d.items.a;
      if (item?.type === "shape") item.w = 9000;
    }),
  );
  await waitFor(() => expect(screen.getByTestId("export-too-large")).toBeTruthy());
  expect((screen.getByTestId("export-save") as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByTestId("export-too-large").textContent).toContain("1×");

  fireEvent.click(screen.getByTestId("export-scale-1"));
  await waitFor(() => expect(screen.queryByTestId("export-too-large")).toBeNull());
});

test("Export saves the chosen options in the board and closes the dialog", async () => {
  const calls: Call[] = [];
  render(
    <ApiContext.Provider value={fakeApi([{ status: "ok" }], calls, [])}>
      <ExportDialog />
    </ApiContext.Provider>,
  );
  act(() => useUiStore.getState().setExportOpen(true));
  await waitFor(() => screen.getByTestId("export-save"));
  fireEvent.click(screen.getByTestId("export-scale-3"));
  fireEvent.click(screen.getByTestId("export-padding-16"));
  await act(async () => void fireEvent.click(screen.getByTestId("export-save")));
  await waitFor(() => expect(useUiStore.getState().exportOpen).toBe(false));
  expect(useBoardStore.getState().doc.exportOptions).toMatchObject({ scale: 3, padding: 16 });
  expect(calls).toHaveLength(1);
});

test("a patterned shape exports its <pattern> over the fill; plain and unfilled shapes do not", () => {
  const plain = shape("a", 0, 0);
  const patterned = shape("b", 200, 0, { style: { ...plain.style, pattern: "stripes" } });
  const unfilled = shape("c", 400, 0, { kind: "text", style: { ...plain.style, fill: "none", pattern: "dots" } });
  const svgOf = (...items: ShapeItem[]) => toSvg({ doc: docWith(...items), options: opts(), selection: new Set(), measurer })!.svg;
  expect(svgOf(plain)).not.toContain("<pattern");
  expect(svgOf(patterned)).toContain("<pattern");
  expect(svgOf(unfilled)).not.toContain("<pattern");
});
